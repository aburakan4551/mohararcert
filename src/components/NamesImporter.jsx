import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { parseNamesWorkbook, analyzeNames } from '../utils/namesImport';

/**
 * Import of a single-column XLSX with a full review before issuing.
 * onImport receives [{ name, verbatim: true }] in file order each time the selection changes.
 */
export default function NamesImporter({ onImport }) {
    const inputRef = useRef(null);
    const [file, setFile] = useState(null); // { name, rows }
    const [skipFirst, setSkipFirst] = useState(false);
    const [keepDuplicates, setKeepDuplicates] = useState(false);
    const [error, setError] = useState('');

    const report = useMemo(() => file && analyzeNames(file.rows, skipFirst), [file, skipFirst]);
    const isIncluded = (item) => !item.issue || (item.issue === 'duplicate' && keepDuplicates);
    const selected = useMemo(() => (report ? report.items.filter(isIncluded) : []), [report, keepDuplicates]);

    useEffect(() => {
        onImport(selected.map(i => ({ name: i.name, prefix: '', verbatim: true })));
    }, [selected]);

    const handleFile = async (f) => {
        if (!f) return;
        setError('');
        setFile(null);
        setKeepDuplicates(false);
        if (!/\.xlsx$/i.test(f.name)) {
            setError('الصيغة المقبولة هي XLSX فقط');
            return;
        }
        try {
            const { rows, firstRowIsHeader } = parseNamesWorkbook(await f.arrayBuffer());
            setSkipFirst(firstRowIsHeader);
            setFile({ name: f.name, rows });
        } catch (e) {
            setError(e.message);
        }
    };

    const box = { padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--bg-muted)', fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--text-secondary)' };
    const check = { display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--text-secondary)', cursor: 'pointer' };

    return (
        <div data-testid="names-importer" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
                style={{ padding: '18px 12px', border: '1.5px dashed var(--border-strong)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-subtle)', color: 'var(--text-primary)', cursor: 'pointer', fontFamily: 'var(--font-sans)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}
            >
                <FileSpreadsheet size={22} style={{ color: 'var(--color-primary-600)' }} />
                <strong style={{ fontSize: 'var(--text-label)' }}>استيراد من Excel</strong>
                <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>ملف XLSX بعمود واحد للأسماء، وتُطبع كما كُتبت تماماً</span>
            </button>
            <input ref={inputRef} type="file" accept=".xlsx" style={{ display: 'none' }}
                onChange={e => { handleFile(e.target.files[0]); e.target.value = ''; }} />

            {error && <div role="alert" style={{ ...box, background: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}>{error}</div>}

            {report && (
                <>
                    <div data-testid="import-counts" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        <span style={box}>عدد الأسماء: {report.total - report.empty}</span>
                        <span style={{ ...box, background: 'var(--color-success-bg)', color: 'var(--color-success)' }}>عدد الشهادات: {selected.length}</span>
                        <span style={box}>المكررة: {report.duplicates}</span>
                        <span style={box}>الصفوف الفارغة: {report.empty}</span>
                    </div>
                    <label style={check}>
                        <input type="checkbox" checked={skipFirst} onChange={e => setSkipFirst(e.target.checked)} />
                        الصف الأول عنوان للعمود وليس اسماً: «{file.rows[0].name}»
                    </label>
                    {report.duplicates > 0 && (
                        <label style={check}>
                            <input type="checkbox" checked={keepDuplicates} onChange={e => setKeepDuplicates(e.target.checked)} />
                            إصدار شهادات للأسماء المكررة أيضاً
                        </label>
                    )}
                    <div style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-md)' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-micro)' }}>
                            <tbody>
                                {report.items.map(item => (
                                    <tr key={item.row} style={{ borderBottom: '1px solid var(--border-subtle)', opacity: isIncluded(item) ? 1 : 0.6 }}>
                                        <td style={{ padding: '6px 8px', color: 'var(--text-muted)', width: '36px' }}>{item.row}</td>
                                        <td style={{ padding: '6px 8px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>{item.name || '—'}</td>
                                        <td style={{ padding: '6px 8px', color: 'var(--color-warning)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                            {item.issue === 'empty' && 'فارغ'}
                                            {item.issue === 'duplicate' && `مكرر (صف ${item.duplicateOf})`}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
