import React from 'react';
import { CheckCircle, Clock } from 'lucide-react';
import { getSignatures, formatApprovalTime } from '../engine/ApprovalEngine/approvalState';

/** Signature state of each party. compact: one line of chips for lists. */
export default function SignatureStatus({ cert, compact = false }) {
    return (
        <div data-testid="signature-status" style={{ display: 'flex', flexDirection: compact ? 'row' : 'column', flexWrap: 'wrap', gap: compact ? '10px' : '12px' }}>
            {getSignatures(cert).map(s => {
                const Icon = s.signed ? CheckCircle : Clock;
                const color = s.signed ? 'var(--color-success)' : 'var(--color-warning)';
                return (
                    <div key={s.id} title={s.signed ? `${s.by} — ${formatApprovalTime(s.at)}` : 'بانتظار التوقيع'}
                        style={{ display: 'flex', alignItems: 'center', gap: compact ? '4px' : '10px' }}>
                        <Icon size={compact ? 13 : 18} style={{ color, flexShrink: 0 }} />
                        <div>
                            <div style={{ fontSize: 'var(--text-micro)', fontWeight: 800, color: 'var(--text-primary)' }}>{s.label}</div>
                            {!compact && (
                                <div style={{ fontSize: 'var(--text-micro)', fontWeight: 600, color: 'var(--text-muted)' }}>
                                    {s.signed ? `${s.by ? `${s.by} — ` : ''}${formatApprovalTime(s.at)}` : 'بانتظار التوقيع'}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
