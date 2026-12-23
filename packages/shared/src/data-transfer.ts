// Data import and export (owner request 2026-11-19 "add export and import data option, and I can import old data"):
// guests of the business and rooms of the active location, as CSV files (they open in Excel and Google Sheets); then
// check-ins and check-outs (owner request 2026-11-19 "use export import option for checkin checkout list", owner choice
// "Past stays (history only)"): every check-in of the active location can be exported and past stays imported as
// history, and the guests in house now can be exported.
// The same column list names the export's headers and the template, and lets the import recognise old files: each
// column has other names that older hotel software commonly uses ("Mobile", "Guest Name", "Tariff", ...).

// The kinds of data that can be exported and imported.
// "reservations" (owner request 2026-12-22 "import and export data to these list tables"): the Reservations list's bookings.
export const DATA_TRANSFER_KINDS = ['guests', 'rooms', 'stays', 'in-house', 'reservations'] as const;

// One kind of data.
export type DataTransferKind = (typeof DATA_TRANSFER_KINDS)[number];

// The kinds that can be imported.
export const DATA_IMPORT_KINDS = ['guests', 'rooms', 'stays', 'in-house', 'reservations'] as const satisfies readonly DataTransferKind[];

// Most rows one import may contain (past stays create several records each, so fewer), and the largest file accepted.
export const DATA_IMPORT_MAX_ROWS = 5000;
export const DATA_IMPORT_MAX_STAY_ROWS = 1000;
export const DATA_IMPORT_MAX_BYTES = 2 * 1024 * 1024;

// One column of a CSV file: the field it fills, the header CloudMyHotel writes, other header names it accepts, whether
// every row needs it, and an example value for the template.
export interface DataColumn {
  field: string;
  header: string;
  aliases: readonly string[];
  required?: boolean;
  example: string;
}

// Guest columns (the business's guests; restricted notes only for roles that may read them).
export const GUEST_COLUMNS: readonly DataColumn[] = [
  { field: 'fullName', header: 'Full name', aliases: ['name', 'guest name', 'guest', 'customer name', 'customer', 'guest full name'], required: true, example: 'Priya Sharma' },
  { field: 'phone', header: 'Phone', aliases: ['mobile', 'mobile no', 'mobile number', 'phone no', 'phone number', 'contact', 'contact no', 'contact number', 'whatsapp', 'whatsapp number', 'cell'], example: '+91 98765 43210' },
  { field: 'email', header: 'Email', aliases: ['email address', 'e-mail', 'mail', 'email id'], example: 'priya@example.com' },
  { field: 'addressLine', header: 'Address', aliases: ['address line', 'street', 'street address', 'address 1', 'full address'], example: '12 MG Road' },
  { field: 'city', header: 'City', aliases: ['town', 'district'], example: 'Bengaluru' },
  { field: 'state', header: 'State', aliases: ['province', 'region'], example: 'Karnataka' },
  { field: 'country', header: 'Country', aliases: [], example: 'India' },
  { field: 'postalCode', header: 'Postal code', aliases: ['pin', 'pincode', 'pin code', 'zip', 'zip code', 'postcode', 'post code'], example: '560001' },
  { field: 'nationality', header: 'Nationality', aliases: ['citizenship'], example: 'Indian' },
  { field: 'dateOfBirth', header: 'Date of birth', aliases: ['dob', 'birth date', 'birthday', 'date of birth (yyyy-mm-dd)'], example: '1990-04-21' },
  { field: 'idDocumentType', header: 'ID type', aliases: ['id proof', 'id proof type', 'id document type', 'document type', 'id', 'proof type'], example: 'National ID' },
  { field: 'idDocumentNumber', header: 'ID number', aliases: ['id no', 'id proof number', 'id proof no', 'document number', 'document no', 'id document number', 'proof number', 'aadhaar number', 'passport number'], example: 'ABCD1234' },
  { field: 'notes', header: 'Notes', aliases: ['remarks', 'comments', 'comment', 'note'], example: '' },
  { field: 'whatsappOffersConsent', header: 'WhatsApp offers', aliases: ['whatsapp consent', 'offers consent', 'marketing consent'], example: 'No' },
];

// Room columns (rooms of the active location; floors and room types are matched by name and added when missing).
export const ROOM_COLUMNS: readonly DataColumn[] = [
  { field: 'roomNumber', header: 'Room number', aliases: ['room', 'room no', 'room num', 'room #', 'room name'], required: true, example: '101' },
  { field: 'floor', header: 'Floor', aliases: ['floor name', 'floor no', 'level'], example: 'First Floor' },
  { field: 'roomType', header: 'Room type', aliases: ['type', 'category', 'room category', 'room class'], required: true, example: 'Deluxe' },
  { field: 'capacity', header: 'Capacity', aliases: ['max guests', 'occupancy', 'max occupancy', 'adults', 'guests'], example: '2' },
  { field: 'maxExtraBeds', header: 'Max extra beds', aliases: ['extra beds', 'extra bed limit'], example: '1' },
  { field: 'standardRate', header: 'Rate', aliases: ['standard rate', 'tariff', 'price', 'room rate', 'rate per night', 'room tariff'], required: true, example: '3500.00' },
  { field: 'extraBedRate', header: 'Extra bed rate', aliases: ['extra bed price', 'extra bed tariff'], example: '800.00' },
  { field: 'status', header: 'Status', aliases: ['room status'], example: 'Active' },
  { field: 'notes', header: 'Notes', aliases: ['remarks', 'comments', 'comment', 'note'], example: '' },
];

// Stay columns: one row per room stay (check-in to check-out). The export lists every check-in of the active location;
// the import adds past, checked-out stays as history (with a finalized bill), never stays in the hotel now or later.
export const STAY_COLUMNS: readonly DataColumn[] = [
  { field: 'bookingNumber', header: 'Booking no.', aliases: ['booking number', 'booking', 'reservation no', 'reservation number', 'folio', 'folio no', 'bill no', 'invoice no', 'receipt no'], example: '' },
  { field: 'fullName', header: 'Guest name', aliases: ['name', 'guest', 'guest full name', 'customer name', 'customer', 'full name'], required: true, example: 'Priya Sharma' },
  { field: 'phone', header: 'Phone', aliases: ['mobile', 'mobile no', 'mobile number', 'phone no', 'phone number', 'contact', 'contact no', 'contact number', 'whatsapp'], example: '+91 98765 43210' },
  { field: 'email', header: 'Email', aliases: ['email address', 'e-mail', 'mail', 'email id'], example: '' },
  { field: 'idDocumentType', header: 'ID type', aliases: ['id proof', 'id proof type', 'id document type', 'document type', 'proof type'], example: 'National ID' },
  { field: 'idDocumentNumber', header: 'ID number', aliases: ['id no', 'id proof number', 'id proof no', 'document number', 'document no', 'proof number'], example: '' },
  { field: 'roomNumber', header: 'Room', aliases: ['room number', 'room no', 'room num', 'room #'], required: true, example: '101' },
  { field: 'checkInDate', header: 'Check-in date', aliases: ['check in', 'checkin', 'check in date', 'checkin date', 'arrival', 'arrival date', 'from', 'from date', 'date in', 'in date'], required: true, example: '2025-03-10' },
  { field: 'checkOutDate', header: 'Check-out date', aliases: ['check out', 'checkout', 'check out date', 'checkout date', 'departure', 'departure date', 'to', 'to date', 'date out', 'out date'], required: true, example: '2025-03-12' },
  { field: 'adults', header: 'Adults', aliases: ['pax', 'persons', 'no of guests', 'no of adults', 'adult'], example: '2' },
  { field: 'children', header: 'Children', aliases: ['kids', 'child', 'no of children'], example: '0' },
  { field: 'rate', header: 'Rate per night', aliases: ['rate', 'tariff', 'room rate', 'room tariff', 'daily rate', 'price per night', 'rate per day'], example: '3000.00' },
  { field: 'tax', header: 'Tax', aliases: ['gst', 'tax amount', 'vat', 'gst amount'], example: '720.00' },
  { field: 'total', header: 'Total', aliases: ['total amount', 'bill amount', 'grand total', 'amount', 'net amount', 'bill total', 'invoice amount'], example: '6720.00' },
  { field: 'paid', header: 'Paid', aliases: ['amount paid', 'paid amount', 'received', 'amount received', 'payment', 'payment amount'], example: '6720.00' },
  { field: 'paymentMethod', header: 'Payment method', aliases: ['payment mode', 'mode', 'pay mode', 'mode of payment', 'payment type'], example: 'Cash' },
  { field: 'status', header: 'Status', aliases: ['stay status', 'booking status'], example: 'Checked out' },
  { field: 'notes', header: 'Notes', aliases: ['remarks', 'comments', 'comment', 'note'], example: '' },
];

// Reservation columns: one row per booked room. The export lists the bookings on the Reservations page (reserved, not yet
// checked in); the import adds bookings from an old system for today or later, each as a confirmed reservation.
export const RESERVATION_COLUMNS: readonly DataColumn[] = [
  { field: 'bookingNumber', header: 'Booking no.', aliases: ['booking number', 'booking', 'booking id', 'reservation no', 'reservation number', 'reservation id', 'confirmation no', 'confirmation number', 'voucher no'], example: '' },
  { field: 'fullName', header: 'Guest name', aliases: ['name', 'guest', 'guest full name', 'customer name', 'customer', 'full name'], required: true, example: 'Priya Sharma' },
  { field: 'phone', header: 'Phone', aliases: ['mobile', 'mobile no', 'mobile number', 'phone no', 'phone number', 'contact', 'contact no', 'contact number', 'whatsapp'], example: '+91 98765 43210' },
  { field: 'email', header: 'Email', aliases: ['email address', 'e-mail', 'mail', 'email id'], example: '' },
  { field: 'roomNumber', header: 'Room', aliases: ['room number', 'room no', 'room num', 'room #'], required: true, example: '101' },
  { field: 'roomType', header: 'Room type', aliases: ['category', 'room category'], example: '' },
  { field: 'checkInDate', header: 'Check-in date', aliases: ['check in', 'checkin', 'check in date', 'checkin date', 'arrival', 'arrival date', 'from', 'from date'], required: true, example: '2027-01-10' },
  { field: 'checkOutDate', header: 'Check-out date', aliases: ['check out', 'checkout', 'check out date', 'checkout date', 'departure', 'departure date', 'to', 'to date'], required: true, example: '2027-01-12' },
  { field: 'adults', header: 'Adults', aliases: ['pax', 'persons', 'no of guests', 'no of adults', 'adult'], example: '2' },
  { field: 'children', header: 'Children', aliases: ['kids', 'child', 'no of children'], example: '0' },
  { field: 'rate', header: 'Rate per night', aliases: ['rate', 'tariff', 'room rate', 'room tariff', 'daily rate', 'price per night', 'rate per day'], example: '3000.00' },
  { field: 'source', header: 'Source', aliases: ['booking source', 'channel', 'booked via', 'booked through', 'mode'], example: 'Phone' },
  { field: 'advance', header: 'Advance paid', aliases: ['advance', 'advance amount', 'deposit'], example: '' },
  { field: 'notes', header: 'Notes', aliases: ['remarks', 'comments', 'comment', 'note', 'special request', 'special requests'], example: '' },
];

// Columns of the in-house list (the guests staying now, on the Check-in page). The export lists them; the import adds guests
// already staying when the hotel moves from an old system (owner request 2026-12-22 "import and export data to these list
// tables"). GRC no., Room type, Type, and Status are export-only (ignored on import).
export const IN_HOUSE_COLUMNS: readonly DataColumn[] = [
  { field: 'bookingNumber', header: 'Booking no.', aliases: ['booking number', 'booking', 'reservation no', 'reservation number', 'folio', 'folio no'], example: '' },
  { field: 'grcNumber', header: 'GRC no.', aliases: ['grc', 'grc number'], example: '' },
  { field: 'fullName', header: 'Guest name', aliases: ['name', 'guest', 'guest full name', 'customer name', 'customer', 'full name'], required: true, example: 'Priya Sharma' },
  { field: 'phone', header: 'Phone', aliases: ['mobile', 'mobile no', 'mobile number', 'phone no', 'phone number', 'contact', 'contact no', 'contact number', 'whatsapp'], example: '+91 98765 43210' },
  { field: 'roomNumber', header: 'Room', aliases: ['room number', 'room no', 'room num', 'room #'], required: true, example: '101' },
  { field: 'roomType', header: 'Room type', aliases: ['category', 'room category'], example: '' },
  { field: 'checkedInAt', header: 'Checked in', aliases: ['check in', 'checkin', 'check in date', 'checkin date', 'check-in date', 'arrival', 'arrival date', 'date in', 'in date'], required: true, example: '2026-12-20 14:30' },
  { field: 'dueOut', header: 'Due out', aliases: ['check out', 'checkout', 'check out date', 'checkout date', 'check-out date', 'departure', 'departure date', 'expected check out', 'date out', 'out date'], required: true, example: '2026-12-24' },
  { field: 'adults', header: 'Adults', aliases: ['pax', 'persons', 'no of guests', 'no of adults', 'adult'], example: '2' },
  { field: 'children', header: 'Children', aliases: ['kids', 'child', 'no of children'], example: '0' },
  { field: 'rate', header: 'Rate per night', aliases: ['rate', 'tariff', 'room rate', 'room tariff', 'daily rate', 'price per night', 'rate per day'], example: '3000.00' },
  { field: 'type', header: 'Type', aliases: [], example: '' },
  { field: 'status', header: 'Status', aliases: [], example: '' },
];

// Staff report transfers (owner request 2026-12-13 "remove print and add export and import option on both salary report
// and attendance report"): each report downloads the chosen month as an Excel workbook, and imports from an old system:
// past attendance days (present with punch times, or leave) on the Attendance report, and salary settings of staff who
// have none yet on the Salary report. Staff are matched by Employee ID, or by name when the file has no IDs.
export const STAFF_TRANSFER_KINDS = ['attendance', 'salary'] as const;

// One kind of staff report transfer.
export type StaffTransferKind = (typeof STAFF_TRANSFER_KINDS)[number];

// Any kind of import or export.
export type TransferKind = DataTransferKind | StaffTransferKind;

// Columns naming the staff member (an Employee ID or a name is needed on every row).
const STAFF_PERSON_COLUMNS: readonly DataColumn[] = [
  { field: 'employeeCode', header: 'Employee ID', aliases: ['emp id', 'employee code', 'emp code', 'staff id', 'staff code', 'emp no', 'employee no', 'employee number', 'code', 'id'], example: 'EMP001' },
  { field: 'name', header: 'Employee', aliases: ['employee name', 'name', 'staff', 'staff name', 'emp name', 'full name'], example: 'Anu Joseph' },
];

// Attendance import columns: one row per staff member per past day.
export const ATTENDANCE_COLUMNS: readonly DataColumn[] = [
  ...STAFF_PERSON_COLUMNS,
  { field: 'date', header: 'Date', aliases: ['attendance date', 'day', 'work date', 'duty date'], required: true, example: '2026-11-03' },
  { field: 'checkIn', header: 'Punch in', aliases: ['in', 'in time', 'time in', 'check in', 'checkin', 'check in time', 'entry', 'entry time', 'login', 'punch in time', 'start', 'start time'], example: '09:05' },
  { field: 'checkOut', header: 'Punch out', aliases: ['out', 'out time', 'time out', 'check out', 'checkout', 'check out time', 'exit', 'exit time', 'logout', 'punch out time', 'end', 'end time'], example: '18:00' },
  { field: 'status', header: 'Status', aliases: ['attendance', 'attendance status', 'present/absent', 'remark', 'remarks', 'type'], example: 'Present' },
];

// Salary import columns: one row per staff member.
export const SALARY_COLUMNS: readonly DataColumn[] = [
  ...STAFF_PERSON_COLUMNS,
  { field: 'salaryType', header: 'Salary type', aliases: ['type', 'pay type', 'wage type', 'salary mode'], example: 'Monthly' },
  { field: 'baseSalary', header: 'Base salary', aliases: ['basic', 'basic salary', 'basic pay', 'salary', 'monthly salary', 'gross', 'wage', 'daily wage', 'pay'], required: true, example: '18000.00' },
  { field: 'expectedWorkingDays', header: 'Expected days', aliases: ['expected working days', 'working days', 'work days', 'days'], example: '26' },
  { field: 'paidLeaveDays', header: 'Paid leave days', aliases: ['paid leave', 'paid leaves', 'leave days', 'leaves'], example: '0' },
  { field: 'daPercent', header: 'DA %', aliases: ['da', 'da percent', 'dearness allowance', 'dearness allowance %'], example: '0' },
  { field: 'allowancePercent', header: 'Allowance %', aliases: ['allowance', 'allowance percent', 'other allowance', 'other allowance %'], example: '0' },
  { field: 'esiPercent', header: 'ESI %', aliases: ['esi', 'esi percent'], example: '0' },
  { field: 'pfPercent', header: 'PF %', aliases: ['pf', 'pf percent', 'epf', 'epf %'], example: '0' },
  { field: 'advancePercent', header: 'Advance %', aliases: ['advance', 'advance percent', 'advance recovery', 'advance recovery %'], example: '0' },
];

// The columns of one kind.
export function dataColumns(kind: TransferKind): readonly DataColumn[] {
  return { guests: GUEST_COLUMNS, rooms: ROOM_COLUMNS, stays: STAY_COLUMNS, 'in-house': IN_HOUSE_COLUMNS, reservations: RESERVATION_COLUMNS, attendance: ATTENDANCE_COLUMNS, salary: SALARY_COLUMNS }[kind];
}

// Turns a header into a comparable key: lower case, letters and digits only ("Mobile No." → "mobileno").
export function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// One row the import could not use, with its line number in the file (the header is line 1).
export interface DataImportProblem {
  row: number;
  messages: string[];
}

// The answer to an import: a check (nothing saved) or the real import.
export interface DataImportResult {
  kind: TransferKind;
  dryRun: boolean;
  // Data rows in the file.
  total: number;
  // Rows added (or, for a check, that would be added).
  created: number;
  // Rows left out because the record is already in CloudMyHotel (or appears earlier in the same file).
  skipped: DataImportProblem[];
  // Rows with mistakes; nothing of them is saved.
  failed: DataImportProblem[];
  // Which file column fills which field, and the file columns that were not recognised (ignored).
  matched: { column: string; field: string; header: string }[];
  ignored: string[];
  // Floors and room types the room import adds (or would add) because no existing one has that name.
  newFloors: string[];
  newRoomTypes: string[];
  // Guests the stay import adds (or would add) because no existing guest matches.
  newGuests: number;
}

// Export formats: a CSV file, an Excel workbook (.xlsx), or the table as JSON (the web app prints it as a PDF report).
export const DATA_EXPORT_FORMATS = ['csv', 'xlsx', 'json'] as const;

// One export format.
export type DataExportFormat = (typeof DATA_EXPORT_FORMATS)[number];

// Report titles of each kind (Excel sheet names and PDF headings).
export const DATA_TRANSFER_TITLES: Readonly<Record<DataTransferKind, string>> = {
  guests: 'Guests',
  rooms: 'Rooms',
  stays: 'Check-ins',
  'in-house': 'Guests in house',
  reservations: 'Reservations',
};

// Fields holding amounts or counts (stored as numbers in Excel and right-aligned in PDF reports).
export const NUMERIC_FIELDS: ReadonlySet<string> = new Set(['capacity', 'maxExtraBeds', 'standardRate', 'extraBedRate', 'adults', 'children', 'rate', 'tax', 'total', 'paid', 'advance']);

// An export as a table (format "json"): what it is, where from, when, and its rows.
export interface DataExportTable {
  kind: DataTransferKind;
  title: string;
  business: string;
  location: string;
  generatedAt: string;
  header: string[];
  numericColumns: number[];
  rows: string[][];
}
