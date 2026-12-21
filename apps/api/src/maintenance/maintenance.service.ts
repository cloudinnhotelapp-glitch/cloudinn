// Room maintenance (owner request 2026-11-29: "Add a Maintenance menu to register complaints/issues against a specific
// room number. After room maintenance change to available"). Everything is for the session's active location.
// - Register: a room, a category, a priority, a description, and whether the room goes out of service until fixed (not
//   allowed while a guest is in the room).
// - Start: the work has begun.
// - Resolve: with an optional note; when the room's last issue that took it out of service is resolved, the room is
//   available again (back in service).
// The room's row is locked while an issue is registered or resolved, so two people doing it at once cannot leave the room
// in the wrong state. Every change is audited.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MaintenanceCategory, MaintenanceIssueView, MaintenanceList, MaintenancePriority, MaintenanceResolveResult, MaintenanceRoomOption } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// What the list and the views read about an issue.
const ISSUE_INCLUDE = {
  room: { select: { id: true, roomNumber: true, roomType: { select: { name: true } }, floor: { select: { name: true } } } },
  reportedBy: { select: { name: true } },
  resolvedBy: { select: { name: true } },
} satisfies Prisma.MaintenanceIssueInclude;
type IssueRow = Prisma.MaintenanceIssueGetPayload<{ include: typeof ISSUE_INCLUDE }>;

// A new issue.
export interface CreateIssueInput {
  roomId: string;
  category: MaintenanceCategory;
  priority?: MaintenancePriority;
  description: string;
  blocksRoom?: boolean;
}

// List filters.
export interface IssueListQuery {
  view?: 'open' | 'resolved';
  search?: string;
  roomId?: string;
}

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Open (open and in progress) or resolved issues of the location, newest first, with the counters.
  async list(scope: PropertyScope, query: IssueListQuery): Promise<MaintenanceList> {
    const where: Prisma.MaintenanceIssueWhereInput = { ...scope, status: query.view === 'resolved' ? 'RESOLVED' : { in: ['OPEN', 'IN_PROGRESS'] } };
    if (query.roomId) where.roomId = query.roomId;
    const search = query.search?.trim();
    if (search) where.OR = [{ room: { roomNumber: { contains: search, mode: 'insensitive' } } }, { description: { contains: search, mode: 'insensitive' } }];
    const [rows, open, inProgress, resolved, roomsOutOfService] = await Promise.all([
      this.prisma.maintenanceIssue.findMany({
        where,
        include: ISSUE_INCLUDE,
        // Open issues: most urgent first; resolved: latest first.
        orderBy: query.view === 'resolved' ? [{ resolvedAt: 'desc' }] : [{ priority: 'desc' }, { createdAt: 'asc' }],
        take: 200,
      }),
      this.prisma.maintenanceIssue.count({ where: { ...scope, status: 'OPEN' } }),
      this.prisma.maintenanceIssue.count({ where: { ...scope, status: 'IN_PROGRESS' } }),
      this.prisma.maintenanceIssue.count({ where: { ...scope, status: 'RESOLVED' } }),
      this.prisma.room.count({ where: { ...scope, archivedAt: null, operationalStatus: 'OUT_OF_SERVICE' } }),
    ]);
    return { items: rows.map(toView), counts: { open, inProgress, resolved, roomsOutOfService } };
  }

  // The location's rooms the form offers (in-service and out-of-service rooms; inactive and deleted rooms are left out).
  async rooms(scope: PropertyScope): Promise<MaintenanceRoomOption[]> {
    const rows = await this.prisma.room.findMany({
      where: { ...scope, archivedAt: null, operationalStatus: { in: ['ACTIVE', 'OUT_OF_SERVICE'] } },
      select: {
        id: true,
        roomNumber: true,
        occupancyStatus: true,
        operationalStatus: true,
        roomType: { select: { name: true } },
        floor: { select: { name: true } },
        _count: { select: { maintenanceIssues: { where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } } } },
      },
      orderBy: { roomNumber: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      roomNumber: row.roomNumber,
      roomTypeName: row.roomType.name,
      floorName: row.floor?.name ?? null,
      occupied: row.occupancyStatus === 'OCCUPIED',
      outOfService: row.operationalStatus === 'OUT_OF_SERVICE',
      openIssues: row._count.maintenanceIssues,
    }));
  }

  // Registers an issue for a room; the room goes out of service unless told not to (refused while a guest is in it).
  async create(scope: PropertyScope, input: CreateIssueInput, userId: string, actor: AuditActor): Promise<MaintenanceIssueView> {
    return this.prisma.$transaction((tx) => this.createInTransaction(tx, scope, input, userId, actor));
  }

  // The same inside a caller's transaction (starting scheduled maintenance registers its issue this way, 2026-12-11).
  async createInTransaction(tx: Prisma.TransactionClient, scope: PropertyScope, input: CreateIssueInput, userId: string, actor: AuditActor): Promise<MaintenanceIssueView> {
    const blocksRoom = input.blocksRoom ?? true;
    const room = await this.lockRoom(tx, scope, input.roomId);
    if (blocksRoom && room.occupancyStatus === 'OCCUPIED') {
      throw new ConflictException(`Room ${room.roomNumber} has a guest in house, so it cannot be put under maintenance. Register the issue without putting the room under maintenance, or move the guest first.`);
    }
    const created = await tx.maintenanceIssue.create({
      data: { ...scope, roomId: room.id, category: input.category, priority: input.priority ?? 'NORMAL', description: input.description, blocksRoom, reportedByUserId: userId },
      include: ISSUE_INCLUDE,
    });
    const tookOut = blocksRoom && room.operationalStatus === 'ACTIVE';
    if (tookOut) await tx.room.update({ where: { id: room.id }, data: { operationalStatus: 'OUT_OF_SERVICE' } });
    await this.audit.record(
      { ...actor, ...scope, action: 'maintenance.issue_created', entityType: 'MaintenanceIssue', entityId: created.id, metadata: { roomNumber: room.roomNumber, category: input.category, priority: created.priority, blocksRoom, roomTakenOutOfService: tookOut } },
      tx,
    );
    return toView(created);
  }

  // Marks an open issue as in progress.
  async start(scope: PropertyScope, issueId: string, actor: AuditActor): Promise<MaintenanceIssueView> {
    const issue = await this.findOrThrow(scope, issueId);
    if (issue.status !== 'OPEN') throw new ConflictException(issue.status === 'RESOLVED' ? 'This issue is already resolved.' : 'Work on this issue has already started.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.maintenanceIssue.updateMany({ where: { id: issue.id, ...scope, status: 'OPEN' }, data: { status: 'IN_PROGRESS', startedAt: new Date() } });
      if (count === 0) throw new ConflictException('This issue was changed in the meantime. Reload the list.');
      await this.audit.record({ ...actor, ...scope, action: 'maintenance.issue_started', entityType: 'MaintenanceIssue', entityId: issue.id, metadata: { roomNumber: issue.room.roomNumber } }, tx);
      return tx.maintenanceIssue.findUniqueOrThrow({ where: { id: issue.id }, include: ISSUE_INCLUDE });
    });
    return toView(updated);
  }

  // Resolves an issue; the room is available again when no other open issue keeps it out of service.
  async resolve(scope: PropertyScope, issueId: string, note: string | null, userId: string, actor: AuditActor): Promise<MaintenanceResolveResult> {
    const found = await this.findOrThrow(scope, issueId);
    if (found.status === 'RESOLVED') throw new ConflictException('This issue is already resolved.');
    return this.prisma.$transaction(async (tx) => {
      const room = await this.lockRoom(tx, scope, found.roomId, true);
      const { count } = await tx.maintenanceIssue.updateMany({
        where: { id: found.id, ...scope, status: { in: ['OPEN', 'IN_PROGRESS'] } },
        data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedByUserId: userId, resolutionNote: note },
      });
      if (count === 0) throw new ConflictException('This issue was changed in the meantime. Reload the list.');
      const stillBlocking = await tx.maintenanceIssue.count({ where: { roomId: room.id, ...scope, blocksRoom: true, status: { in: ['OPEN', 'IN_PROGRESS'] } } });
      // After the maintenance the room is available again (owner request), unless another open issue still keeps it out.
      const roomAvailableAgain = found.blocksRoom && stillBlocking === 0 && room.operationalStatus === 'OUT_OF_SERVICE';
      if (roomAvailableAgain) await tx.room.update({ where: { id: room.id }, data: { operationalStatus: 'ACTIVE' } });
      await this.audit.record(
        { ...actor, ...scope, action: 'maintenance.issue_resolved', entityType: 'MaintenanceIssue', entityId: found.id, metadata: { roomNumber: room.roomNumber, roomAvailableAgain, otherIssuesKeepingRoomOut: stillBlocking } },
        tx,
      );
      const issue = await tx.maintenanceIssue.findUniqueOrThrow({ where: { id: found.id }, include: ISSUE_INCLUDE });
      return { issue: toView(issue), roomAvailableAgain };
    });
  }

  // Deletes an issue (owner request 2026-12-21). An open one no longer keeps its room out of service.
  async remove(scope: PropertyScope, issueId: string, actor: AuditActor): Promise<void> {
    const found = await this.findOrThrow(scope, issueId);
    await this.prisma.$transaction(async (tx) => {
      const room = await this.lockRoom(tx, scope, found.roomId, true);
      const open = await tx.maintenanceIssue.count({ where: { id: found.id, ...scope, status: { in: ['OPEN', 'IN_PROGRESS'] } } });
      const { count } = await tx.maintenanceIssue.deleteMany({ where: { id: found.id, ...scope } });
      if (count === 0) throw new NotFoundException('Maintenance issue not found.');
      const stillBlocking = await tx.maintenanceIssue.count({ where: { roomId: room.id, ...scope, blocksRoom: true, status: { in: ['OPEN', 'IN_PROGRESS'] } } });
      const roomAvailableAgain = open > 0 && found.blocksRoom && stillBlocking === 0 && room.operationalStatus === 'OUT_OF_SERVICE';
      if (roomAvailableAgain) await tx.room.update({ where: { id: room.id }, data: { operationalStatus: 'ACTIVE' } });
      await this.audit.record(
        { ...actor, ...scope, action: 'maintenance.issue_deleted', entityType: 'MaintenanceIssue', entityId: found.id, metadata: { roomNumber: room.roomNumber, category: found.category, status: found.status, roomAvailableAgain } },
        tx,
      );
    });
  }

  // Locks a room of the location for the rest of the transaction and reads it; inactive or deleted rooms are refused
  // (unless resolving an issue on them).
  private async lockRoom(tx: Prisma.TransactionClient, scope: PropertyScope, roomId: string, anyState = false) {
    await tx.$queryRaw`SELECT 1 FROM "rooms" WHERE "id" = ${roomId}::uuid AND "locationId" = ${scope.locationId}::uuid FOR UPDATE`;
    const room = await tx.room.findFirst({ where: { id: roomId, ...scope }, select: { id: true, roomNumber: true, occupancyStatus: true, operationalStatus: true, archivedAt: true } });
    if (!room) throw new NotFoundException('Room not found at this location.');
    if (!anyState && (room.archivedAt || room.operationalStatus === 'INACTIVE')) throw new BadRequestException([`Room ${room.roomNumber} is not in use. Choose another room.`]);
    return room;
  }

  // Loads an issue of the location, or answers 404.
  private async findOrThrow(scope: PropertyScope, issueId: string): Promise<IssueRow> {
    const issue = await this.prisma.maintenanceIssue.findFirst({ where: { id: issueId, ...scope }, include: ISSUE_INCLUDE });
    if (!issue) throw new NotFoundException('Maintenance issue not found.');
    return issue;
  }
}

// The API view of an issue.
function toView(row: IssueRow): MaintenanceIssueView {
  return {
    id: row.id,
    room: { id: row.room.id, roomNumber: row.room.roomNumber, roomTypeName: row.room.roomType.name, floorName: row.room.floor?.name ?? null },
    category: row.category,
    priority: row.priority,
    description: row.description,
    status: row.status,
    blocksRoom: row.blocksRoom,
    reportedBy: row.reportedBy.name,
    reportedAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolvedBy?.name ?? null,
    resolutionNote: row.resolutionNote,
  };
}
