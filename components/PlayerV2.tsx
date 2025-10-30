"use client";

import React from 'react';
import { SessionDocument } from '../types/schemas';
import { buildRenderModel } from '../lib/playerRenderModel';

type Props = {
  session: SessionDocument;
  onSubmit: (entryId: string, payload: unknown) => Promise<void>;
};

export default function PlayerV2({ session, onSubmit }: Props) {
  const items = React.useMemo(() => buildRenderModel(session.flowHistory || [], session.flowMap), [session.flowHistory, session.flowMap]);

  return (
    <div className="font-sans">
      {items.map(item => (
        <div key={`${item.historySeq}_${item.entryId}`} className="mb-6">
          {renderItem(item, onSubmit)}
        </div>
      ))}
    </div>
  );
}

function renderItem(item: any, onSubmit: (entryId: string, payload: unknown) => Promise<void>) {
  const s = item.snapshot || {};
  switch (item.type) {
    case 'background':
      return <div style={{ minHeight: 1, backgroundColor: (s as any).color as string }} />;
    case 'heading':
      return (
        <div className="py-6">
          {(s as any).topText && <div className="text-sm opacity-70 mb-1">{(s as any).topText}</div>}
          <div className="text-3xl font-semibold">{(s as any).renderedContent || ''}</div>
        </div>
      );
    case 'text':
      return (
        <div className="py-4 whitespace-pre-wrap">{(s as any).renderedContent || ''}</div>
      );
    case 'text-input':
      if (item.interactive) {
        return <InteractiveTextInput prompt={(s as any).prompt || ''} entryId={item.entryId} onSubmit={onSubmit} />;
      }
      return (
        <div className="py-4">
          <div className="italic opacity-70 mb-2">{(s as any).prompt || ''}</div>
          <div className="whitespace-pre-wrap">{(s as any).response || ''}</div>
        </div>
      );
    case 'ai-process':
    case 'ai-branch':
      return (
        <div className="py-4">
          <div className="italic opacity-70 mb-2">{(s as any).prompt || ''}</div>
          <div className="whitespace-pre-wrap">{(s as any).response || (s as any).renderedContent || ''}</div>
        </div>
      );
    case 'card-stack':
    case 'select-card-stack':
      return (
        <div className="py-4">
          {(s as any).prompt && <div className="italic opacity-70 mb-2">{(s as any).prompt}</div>}
          {/* For V2: historical items render frozen cards; interactive cards handled in a dedicated interactive version later */}
          <div className="text-sm opacity-60">{Array.isArray((s as any).data) ? `${(s as any).data.length} cards` : ''}</div>
        </div>
      );
    default:
      return null;
  }
}

function InteractiveTextInput({ prompt, entryId, onSubmit }: { prompt: string; entryId: string; onSubmit: (entryId: string, payload: unknown) => Promise<void> }) {
  const [value, setValue] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  return (
    <div className="py-4">
      <div className="italic opacity-70 mb-2">{prompt}</div>
      <textarea className="w-full border rounded p-2" rows={3} value={value} onChange={e => setValue(e.target.value)} disabled={submitting} />
      <div className="mt-2">
        <button className="px-3 py-1 bg-black text-white rounded disabled:opacity-50" disabled={submitting} onClick={async () => {
          setSubmitting(true);
          try { await onSubmit(entryId, value); } finally { setSubmitting(false); }
        }}>Submit</button>
      </div>
    </div>
  );
}


