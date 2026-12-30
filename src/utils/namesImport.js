/**
 * Reads a single-column XLSX of recipient names. Names are kept exactly as typed
 * (only invisible leading/trailing spaces are dropped): no title is added, removed or moved.
 */
import * as XLSX from 'xlsx';

const HEADER_WORDS = ['الاسم', 'اسم', 'الأسماء', 'الاسماء', 'أسماء', 'اسماء', 'اسم المستفيد', 'أسماء المستفيدين', 'اسماء المستفيدين', 'الاسم الكامل', 'اسم الموظف', 'name', 'names', 'full name'];

const comparable = (name) => name.normalize('NFC').replace(/[\u200e\u200f\u061c]/g, '').replace(/\s+/g, ' ').trim();

/** @returns {{rows: Array<{row:number, name:string}>, firstRowIsHeader: boolean}} */
export const parseNamesWorkbook = (arrayBuffer) => {
    const bytes = new Uint8Array(arrayBuffer);
    // XLSX is a ZIP package; this also catches other formats renamed to .xlsx
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('الملف ليس بصيغة XLSX صحيحة');

    const workbook = XLSX.read(bytes, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet || !sheet['!ref']) throw new Error('ورقة العمل الأولى فارغة');

    const range = XLSX.utils.decode_range(sheet['!ref']);
    const table = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: true, range: { s: { r: 0, c: 0 }, e: range.e } });

    const usedColumns = new Set();
    table.forEach(cells => cells.forEach((v, c) => { if (String(v).trim()) usedColumns.add(c); }));
    if (usedColumns.size === 0) throw new Error('لا توجد أسماء في الملف');
    if (usedColumns.size > 1) throw new Error(`يجب أن يحتوي الملف على عمود واحد فقط، والموجود ${usedColumns.size} أعمدة`);

    const col = [...usedColumns][0];
    const rows = table.map((cells, i) => ({ row: i + 1, name: String(cells[col] ?? '').trim() }));
    while (rows.length && !rows[rows.length - 1].name) rows.pop();
    return { rows, firstRowIsHeader: HEADER_WORDS.includes(comparable(rows[0].name).toLowerCase()) };
};

/** Flags empty and repeated names; order and text are untouched. */
export const analyzeNames = (rows, skipFirstRow) => {
    const firstSeen = new Map();
    const items = rows.slice(skipFirstRow ? 1 : 0).map(({ row, name }) => {
        if (!name) return { row, name, issue: 'empty' };
        const key = comparable(name);
        if (firstSeen.has(key)) return { row, name, issue: 'duplicate', duplicateOf: firstSeen.get(key) };
        firstSeen.set(key, row);
        return { row, name, issue: null };
    });
    return {
        items,
        total: items.length,
        empty: items.filter(i => i.issue === 'empty').length,
        duplicates: items.filter(i => i.issue === 'duplicate').length,
        unique: firstSeen.size
    };
};
