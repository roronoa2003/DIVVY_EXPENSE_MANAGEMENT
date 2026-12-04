'use client';

import { useMemo, useRef, useState } from 'react';
import { m, AnimatePresence } from 'motion/react';

import Box from '@mui/material/Box';
import Step from '@mui/material/Step';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import Stepper from '@mui/material/Stepper';
import MenuItem from '@mui/material/MenuItem';
import StepLabel from '@mui/material/StepLabel';
import TextField from '@mui/material/TextField';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import LinearProgress from '@mui/material/LinearProgress';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { Label } from 'src/components/label';
import { HeroButton } from 'src/components/hero-button';

import { useDivvy } from '../store';
import { splitCents, recognizeBill } from '../ocr';
import { money, initials, todayISO, CATEGORIES, categoryColor } from '../format';

import type { Member, ReceiptAnalysis } from '../types';

// ----------------------------------------------------------------------

const FEE_ITEM = 'Tax, tip & fees';
type Step = 'capture' | 'review' | 'split';
type EditableItem = { name: string; quantity: number; unit_price: string; category: string; assigned: number[] };

/** Recompute every item's per-person amounts (equal; tax/tip in proportion to what each person ordered). */
function allocate(items: EditableItem[]) {
  const subtotals = new Map<number, number>();
  const rows = items.map((item) => {
    const line = item.quantity * Number(item.unit_price);
    const fee = item.name === FEE_ITEM;
    const shares = splitCents(line, item.assigned, fee ? subtotals : undefined);
    if (!fee) shares.forEach((v, k) => subtotals.set(k, (subtotals.get(k) ?? 0) + v));
    return { ...item, line, shares };
  });
  const totals = new Map<number, number>();
  rows.forEach((r) => r.shares.forEach((v, k) => totals.set(k, Math.round(((totals.get(k) ?? 0) + v) * 100) / 100)));
  return { rows, totals };
}

export function ScanDialog({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const { detail, me, analyzeReceipt, addScannedExpense } = useDivvy();
  const members: Member[] = useMemo(() => detail?.members ?? [], [detail]);
  const nameOf = (id: number) => members.find((x) => x.id === id)?.name ?? 'Former member';

  const [step, setStep] = useState<Step>('capture');
  const [preview, setPreview] = useState<string | null>(null);
  const [ocr, setOcr] = useState<{ status: string; progress: number } | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [payer, setPayer] = useState<number>(me.id);
  const [people, setPeople] = useState<number[]>(() => members.map((x) => x.id));
  const [hints, setHints] = useState('');
  const [analysis, setAnalysis] = useState<ReceiptAnalysis | null>(null);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Other');
  const [day, setDay] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const { rows, totals } = useMemo(() => allocate(items), [items]);

  // ------------------------------------------------------------------ step 1: OCR
  const readFile = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose a photo or screenshot of the bill (JPG, PNG, HEIC…).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('That image is over 15 MB. Try a smaller photo.');
      return;
    }
    setError('');
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    setOcr({ status: 'Loading OCR engine', progress: 0 });
    try {
      const result = await recognizeBill(file, setOcr);
      if (result.text.length < 3) throw new Error('No text found');
      setText(result.text);
      setConfidence(result.confidence);
      setStep('review');
    } catch {
      setError('Could not read text from that image. Try a sharper, well-lit photo — or paste the text instead.');
    } finally {
      setOcr(null);
    }
  };

  // ------------------------------------------------------------------ step 2: AI categorise + split
  const analyse = async () => {
    if (!people.length) {
      setError('Choose at least one person who shares the bill.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await analyzeReceipt({ text, payer_id: payer, participants: people, hints });
      setAnalysis(r);
      setItems(
        r.items.map((it) => ({
          name: it.name,
          quantity: it.quantity,
          unit_price: it.unit_price,
          category: it.category,
          assigned: it.assignments.map((a) => a.user_id),
        }))
      );
      setDescription(r.merchant || 'Scanned bill');
      setCategory(r.category);
      setDay(r.date && r.date <= todayISO() ? r.date : todayISO());
      setStep('split');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (index: number, user: number) =>
    setItems((list) =>
      list.map((it, i) => {
        if (i !== index) return it;
        const has = it.assigned.includes(user);
        if (has && it.assigned.length === 1) return it; // someone must share every item
        return { ...it, assigned: has ? it.assigned.filter((u) => u !== user) : [...it.assigned, user] };
      })
    );

  // ------------------------------------------------------------------ step 3: save
  const save = async () => {
    if (!analysis) return;
    setBusy(true);
    setError('');
    try {
      await addScannedExpense({
        description: description.trim() || 'Scanned bill',
        amount: analysis.total,
        category,
        date: day,
        payer_id: payer,
        receipt: {
          merchant: analysis.merchant,
          ocr_text: text,
          items: rows.map((r) => ({
            name: r.name,
            quantity: r.quantity,
            unit_price: r.unit_price,
            category: r.category,
            assignments: [...r.shares].map(([user_id, amount]) => ({ user_id, amount: amount.toFixed(2) })),
          })),
        },
      });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const stepIndex = { capture: 0, review: 1, split: 2 }[step];

  const personChip = (id: number, on: boolean, onClick?: () => void, size = 30) => (
    <Tooltip key={id} title={`${nameOf(id)}${on ? '' : ' (not sharing)'}`}>
      <ButtonBase
        onClick={onClick}
        aria-pressed={on}
        aria-label={`${nameOf(id)} ${on ? 'shares' : 'does not share'}`}
        sx={{ borderRadius: '50%' }}
      >
        <Avatar
          sx={{
            width: size,
            height: size,
            fontSize: size * 0.4,
            transition: 'all 160ms',
            bgcolor: on ? 'primary.main' : 'action.disabledBackground',
            color: on ? 'common.white' : 'text.disabled',
            opacity: on ? 1 : 0.7,
          }}
        >
          {initials(nameOf(id))}
        </Avatar>
      </ButtonBase>
    </Tooltip>
  );

  return (
    <Dialog open fullWidth maxWidth="md" fullScreen={phone} onClose={busy || ocr ? undefined : onClose} aria-labelledby="scan-title">
      <DialogTitle id="scan-title" sx={{ pb: 1 }}>
        Scan a bill
      </DialogTitle>
      <Box sx={{ px: 3, pb: 1 }}>
        <Stepper activeStep={stepIndex} alternativeLabel={!phone}>
          {['Photo', 'Review text', 'AI split'].map((l) => (
            <Step key={l}>
              <StepLabel>{l}</StepLabel>
            </Step>
          ))}
        </Stepper>
      </Box>

      <DialogContent sx={{ pt: 2 }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={step}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24, transition: { duration: 0.12 } }}
          >
            {step === 'capture' && (
              <Box sx={{ display: 'grid', gap: 2 }}>
                <Box
                  role="button"
                  tabIndex={0}
                  aria-label="Choose a bill photo"
                  onClick={() => !ocr && fileInput.current?.click()}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    readFile(e.dataTransfer.files?.[0]);
                  }}
                  sx={{
                    p: { xs: 3, sm: 5 },
                    gap: 2,
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    alignItems: 'center',
                    borderRadius: 2,
                    cursor: ocr ? 'progress' : 'pointer',
                    border: 2,
                    borderStyle: 'dashed',
                    borderColor: dragging ? 'primary.main' : 'divider',
                    bgcolor: dragging ? 'action.hover' : 'background.neutral',
                    transition: 'border-color 160ms, background-color 160ms',
                  }}
                >
                  {preview ? (
                    <Box
                      component="img"
                      src={preview}
                      alt="Bill preview"
                      sx={{ width: 120, height: 160, objectFit: 'cover', borderRadius: 1.5, boxShadow: 3 }}
                    />
                  ) : (
                    <Box sx={{ fontSize: 48, lineHeight: 1 }} aria-hidden>
                      🧾
                    </Box>
                  )}
                  <Box sx={{ flexGrow: 1, width: 1, textAlign: { xs: 'center', sm: 'left' } }}>
                    <Typography variant="subtitle1">{ocr ? ocr.status : 'Drop a photo of the bill, or tap to choose'}</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {ocr
                        ? `${Math.round(ocr.progress * 100)}%`
                        : 'Text is read on this device. Only the extracted text is sent to the AI.'}
                    </Typography>
                    {ocr && <LinearProgress variant="determinate" value={ocr.progress * 100} sx={{ mt: 1.5 }} />}
                  </Box>
                  <input
                    ref={fileInput}
                    hidden
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Bill photo"
                    onChange={(e) => {
                      readFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </Box>
                <Divider sx={{ typography: 'overline', color: 'text.disabled' }}>or</Divider>
                <TextField
                  multiline
                  minRows={4}
                  label="Paste the bill text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  slotProps={{ input: { sx: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 } } }}
                />
              </Box>
            )}

            {step === 'review' && (
              <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { md: '1.1fr 1fr' } }}>
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                    <Typography variant="subtitle2">Extracted text</Typography>
                    {confidence !== null && (
                      <Label color={confidence >= 80 ? 'success' : confidence >= 60 ? 'warning' : 'error'}>
                        OCR {confidence}% confident
                      </Label>
                    )}
                  </Box>
                  <TextField
                    multiline
                    fullWidth
                    minRows={10}
                    maxRows={18}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    helperText="Fix any obvious misreads before asking the AI."
                    slotProps={{ input: { sx: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 } } }}
                  />
                </Box>
                <Box sx={{ display: 'grid', gap: 2.5, alignContent: 'start' }}>
                  <TextField select label="Paid by" value={payer} onChange={(e) => setPayer(Number(e.target.value))}>
                    {members.map((x) => (
                      <MenuItem key={x.id} value={x.id}>
                        {x.name}
                        {x.id === me.id ? ' (you)' : ''}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Box>
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>
                      Split between <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>— tap to include or exclude</Typography>
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                      {members.map((x) => {
                        const on = people.includes(x.id);
                        return (
                          <ButtonBase
                            key={x.id}
                            aria-pressed={on}
                            onClick={() => setPeople((p) => (on ? p.filter((i) => i !== x.id) : [...p, x.id]))}
                            sx={{
                              pl: 0.5,
                              pr: 1.25,
                              py: 0.5,
                              gap: 1,
                              borderRadius: 5,
                              border: 1,
                              borderColor: on ? 'primary.main' : 'divider',
                              bgcolor: on ? 'action.selected' : 'transparent',
                              typography: 'body2',
                              transition: 'all 160ms',
                            }}
                          >
                            <Avatar sx={{ width: 24, height: 24, fontSize: 11, bgcolor: on ? 'primary.main' : undefined }}>
                              {initials(x.name)}
                            </Avatar>
                            {x.name}
                          </ButtonBase>
                        );
                      })}
                    </Box>
                  </Box>
                  <TextField
                    label="Hints for the AI (optional)"
                    placeholder="e.g. Sam had the tiramisu; wine was for Ana and me"
                    value={hints}
                    onChange={(e) => setHints(e.target.value.slice(0, 500))}
                    multiline
                    minRows={2}
                  />
                </Box>
              </Box>
            )}

            {step === 'split' && analysis && (
              <Box sx={{ display: 'grid', gap: 2.5 }}>
                {analysis.duplicate_of && (
                  <Alert severity="warning">
                    This looks like a bill already saved: “{analysis.duplicate_of.description}” on {analysis.duplicate_of.date} for{' '}
                    {money(analysis.duplicate_of.amount)}.
                  </Alert>
                )}
                {analysis.notes && (
                  <Alert severity="info" icon={<span aria-hidden>✨</span>}>
                    {analysis.notes}
                  </Alert>
                )}
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '2fr 1.4fr 1fr' } }}>
                  <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value.slice(0, 255))} />
                  <TextField
                    select
                    label="Category (AI suggested)"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 360 } } } } } }}
                  >
                    {CATEGORIES.map((c) => (
                      <MenuItem key={c} value={c}>
                        {c}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    label="Date"
                    type="date"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayISO() } }}
                  />
                </Box>

                <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
                  {rows.map((r, i) => (
                    <Box
                      key={`${r.name}-${i}`}
                      sx={{
                        px: 2,
                        py: 1.5,
                        gap: 1.5,
                        display: 'grid',
                        alignItems: 'center',
                        gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0, 1.6fr) auto minmax(0, 1.4fr)' },
                        borderTop: i ? 1 : 0,
                        borderColor: 'divider',
                        bgcolor: r.name === FEE_ITEM ? 'background.neutral' : 'transparent',
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" noWrap title={r.name}>
                          {r.name}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.25 }}>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {r.quantity} × {money(r.unit_price)}
                          </Typography>
                          <Label color={categoryColor(r.category)}>{r.category}</Label>
                        </Box>
                      </Box>
                      <Typography variant="subtitle2" sx={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {money(r.line)}
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, gridColumn: { xs: '1 / -1', sm: 'auto' }, justifyContent: { sm: 'flex-end' } }}>
                        {r.name === FEE_ITEM ? (
                          <Typography variant="caption" sx={{ color: 'text.secondary', alignSelf: 'center' }}>
                            shared in proportion to what each person ordered
                          </Typography>
                        ) : (
                          people.map((id) => personChip(id, r.assigned.includes(id), () => toggle(i, id)))
                        )}
                      </Box>
                    </Box>
                  ))}
                  <Box sx={{ px: 2, py: 1.5, display: 'flex', justifyContent: 'space-between', borderTop: 1, borderColor: 'divider', bgcolor: 'action.hover' }}>
                    <Typography variant="subtitle1">Total</Typography>
                    <Typography variant="subtitle1">{money(analysis.total)}</Typography>
                  </Box>
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Each person owes {nameOf(payer)}
                  </Typography>
                  <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(220px, 1fr))' } }}>
                    {[...totals].sort((a, b) => b[1] - a[1]).map(([id, amount]) => (
                      <Box key={id} sx={{ p: 1.25, gap: 1.25, display: 'flex', alignItems: 'center', borderRadius: 1.5, bgcolor: 'background.neutral' }}>
                        {personChip(id, true, undefined, 28)}
                        <Typography variant="body2" sx={{ flexGrow: 1, minWidth: 0 }} noWrap>
                          {nameOf(id)}
                          {id === payer ? ' (paid)' : ''}
                        </Typography>
                        <Typography variant="subtitle2">{money(amount)}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
                {analysis.adjusted_items && (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    The listed items didn’t add up to the total (discounts or unreadable lines), so the bill is kept as one line.
                  </Typography>
                )}
              </Box>
            )}
          </m.div>
        </AnimatePresence>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1, flexWrap: 'wrap' }}>
        {step !== 'capture' && (
          <HeroButton tone="outline" isDisabled={busy} onPress={() => setStep(step === 'split' ? 'review' : 'capture')}>
            Back
          </HeroButton>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <HeroButton tone="outline" isDisabled={busy || !!ocr} onPress={onClose}>
          Cancel
        </HeroButton>
        {step === 'capture' && (
          <HeroButton isDisabled={!!ocr || text.trim().length < 3} onPress={() => setStep('review')}>
            Use this text
          </HeroButton>
        )}
        {step === 'review' && (
          <HeroButton isLoading={busy} isDisabled={text.trim().length < 3} onPress={analyse}>
            {busy ? 'Analysing…' : 'Categorise & split with AI'}
          </HeroButton>
        )}
        {step === 'split' && (
          <HeroButton isLoading={busy} onPress={save}>
            Save {analysis ? money(analysis.total) : ''}
          </HeroButton>
        )}
      </DialogActions>
    </Dialog>
  );
}
