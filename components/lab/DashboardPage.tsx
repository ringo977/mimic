'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { Calendar, CalendarPlus, CalendarOff, FlaskConical, Snowflake, ShoppingCart, BookOpen, AlertTriangle, Clock, Award, Download, FileText, ChevronLeft, ChevronRight, X, XCircle, Pencil, Trash2, Plus, Moon, MapPin, User as UserIcon, Hourglass, CheckCircle2, CalendarDays, Rows3, Star } from 'lucide-react';
import { useLabContext } from './LabContext';
import AbsenceStatusBadge from './AbsenceStatusBadge';
import {todayStr, rolePermissions, formatTime, formatDate, isWorkingHour, buildBookingSlots,
  validateBookingPolicy, slotLabel, seatsTaken, isSlotFull, slotsUsedInWeek, hoursUsedOnDay, weekStart, addDaysStr,
  policyCapacity, policyAdvanceDays, userGroupOf, userGroupLabel, bookingNeedsApproval, isExtraHours, isBookableTime, describeBookingPolicy, instrumentCategories, buildSeriesDays, closureOn, closureLabel, closureBookingError,
  absenceTypeMeta, absenceRequestLabel, absenceWhenLabel, isCertifiedFor, isResponsibleOf, effectiveRole } from '@/data/lab-data';
import type { Booking, Instrument, LabUser, BookingSettings, SeriesMode, Absence } from '@/data/lab-data';
import { fetchBookingsForSlot } from '@/lib/supabase-data';
import MultiDayFields from './MultiDayFields';
import { openManualFile } from './ManualsPage';

const INSTRUMENT_PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#a855f7'];

function localDateStr(d: Date): string { return d.toLocaleDateString('en-CA'); }
// Red hatch laid over the days the Politecnico is closed
const CLOSED_HATCH = 'repeating-linear-gradient(135deg, rgba(239,68,68,0.10) 0 6px, transparent 6px 14px)';

// Monday-based start of the week containing `ref`
function startOfWeek(ref: Date): Date {
  const d = new Date(ref);
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  d.setDate(d.getDate() - day);
  d.setHours(12, 0, 0, 0);
  return d;
}

const EPS = 1e-9;
const HOUR_PX = 46; // pixel height of one hour row

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const update = () => setMatches(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, [query]);
  return matches;
}

// "Add to Google Calendar" pre-filled event link (no account linking needed).
function googleCalendarUrl(b: Booking, instrumentName: string): string {
  const stamp = (dateStr: string, hour: number) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d, Math.floor(hour), Math.round((hour % 1) * 60));
    return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  };
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${instrumentName} — MiMic Lab booking`,
    dates: `${stamp(b.date, b.startHour)}/${stamp(b.date, b.endHour)}`,
    details: b.notes || 'Lab instrument booking',
    location: 'MiMic Lab, Politecnico di Milano',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// A booking is 'past' once it has fully ended, 'current' while running, else 'future'.
function bookingStatus(b: Booking, todayStr: string, nowHour: number): 'past' | 'current' | 'future' {
  if (b.date < todayStr) return 'past';
  if (b.date > todayStr) return 'future';
  if (b.endHour <= nowHour + EPS) return 'past';
  if (b.startHour <= nowHour + EPS) return 'current';
  return 'future';
}

// Assign overlapping same-day bookings to side-by-side lanes (like Google Calendar).
function layoutDayEvents(evts: Booking[]): { ev: Booking; lane: number; lanes: number }[] {
  const sorted = [...evts].sort((a, b) => a.startHour - b.startHour || a.endHour - b.endHour);
  const out: { ev: Booking; lane: number; lanes: number }[] = [];
  let cluster: Booking[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const laneEnds: number[] = [];
    const laneOf = new Map<string, number>();
    cluster.forEach(ev => {
      let lane = laneEnds.findIndex(end => ev.startHour >= end - EPS);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(ev.endHour); }
      else laneEnds[lane] = ev.endHour;
      laneOf.set(ev.id, lane);
    });
    const lanes = laneEnds.length;
    cluster.forEach(ev => out.push({ ev, lane: laneOf.get(ev.id) ?? 0, lanes }));
    cluster = [];
  };
  sorted.forEach(ev => {
    if (cluster.length && ev.startHour >= clusterEnd - EPS) { flush(); clusterEnd = -Infinity; }
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, ev.endHour);
  });
  if (cluster.length) flush();
  return out;
}

type RangePreset = 'work' | 'open' | 'all';

type ModalState =
  | { mode: 'view'; booking: Booking }
  | { mode: 'create'; date: string; startHour: number; endHour?: number; instrumentId?: string };

type DragState =
  | { kind: 'create'; date: string; colTop: number; anchor: number; start: number; end: number; moved: boolean }
  | { kind: 'move'; booking: Booking; date: string; colTop: number; grab: number; dur: number; lowStart: number; lowEnd: number; start: number; end: number; moved: boolean }
  | { kind: 'resize-top' | 'resize-bottom'; booking: Booking; date: string; colTop: number; lowStart: number; lowEnd: number; start: number; end: number; moved: boolean };

function BookingModal({ state, onClose }: { state: ModalState; onClose: () => void }) {
  const { user, users, permissions, bookings, instruments, bookingSettings, addBooking, updateBooking, removeBooking, addBookingSeries, removeBookingSeries, approveBooking, canManageAllBookings } = useLabContext();
  const slots = useMemo(() => buildBookingSlots(bookingSettings), [bookingSettings]);
  const step = bookingSettings.slotMinutes / 60;
  const todayStr = new Date().toLocaleDateString('en-CA');
  const nowHour = (() => { const n = new Date(); return n.getHours() + n.getMinutes() / 60; })();

  const existing = state.mode === 'view' ? state.booking : null;
  const isMine = existing ? existing.userId === user.id : true;
  const [instrumentId, setInstrumentId] = useState(existing?.instrumentId ?? (state.mode === 'create' ? state.instrumentId ?? '' : ''));
  // Booking managers everywhere; the responsible of the chosen instrument on that instrument.
  const isManager = canManageAllBookings || isResponsibleOf(user, instruments.find(i => i.id === (instrumentId || existing?.instrumentId)));
  const status = existing ? bookingStatus(existing, todayStr, nowHour) : 'future';
  // Full change + cancel: managers anytime; owners only on future bookings.
  const canModify = isManager || (isMine && status === 'future');

  const [editing, setEditing] = useState(state.mode === 'create');
  const [date, setDate] = useState(existing?.date ?? (state.mode === 'create' ? state.date : todayStr));
  const [startHour, setStartHour] = useState<number>(existing?.startHour ?? (state.mode === 'create' ? state.startHour : bookingSettings.workStartHour));
  const [endHour, setEndHour] = useState<number>(existing?.endHour ?? (state.mode === 'create' ? (state.endHour ?? Math.min(state.startHour + 1, bookingSettings.openEndHour)) : bookingSettings.workStartHour + 1));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [newEnd, setNewEnd] = useState<number>(existing?.endHour ?? 0);
  // Multi-day series (instruments with policy.multiDay), new bookings only
  const [bookUntil, setBookUntil] = useState('');
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [seriesMode, setSeriesMode] = useState<SeriesMode>('continuous');

  // In-progress booking owned by the user: end time can still be adjusted,
  // but never earlier than now. (Works on touch devices too, where the
  // drag-to-resize gesture is unavailable.)
  const extendOptions = existing
    ? [...slots.filter(s => s > Math.max(nowHour, existing.startHour) + EPS), bookingSettings.openEndHour]
    : [];
  const saveNewEnd = () => {
    if (!existing || newEnd === existing.endHour) return;
    const clash = isSlotFull(bookings, instruments.find(i => i.id === existing.instrumentId), existing.instrumentId, existing.date, existing.startHour, newEnd, existing.id);
    if (clash) { setError('No seat left: the extension overlaps existing bookings.'); return; }
    const closed = closureOn(existing.date, bookingSettings);
    if (closed && !canManageAllBookings && newEnd > existing.endHour + EPS) { setError(closureBookingError(existing.date, closed)); return; }
    updateBooking({ ...existing, endHour: newEnd });
    onClose();
  };

  const bookableInstruments = instruments.filter(i => isCertifiedFor(user, i) || i.id === instrumentId);
  const inst = instruments.find(i => i.id === (instrumentId || existing?.instrumentId));
  // Instruments with their own rules (the PDMS hood: fixed slots, weekly quota)
  const policy = inst?.bookingPolicy;
  const fixedSlots = policy?.slots && policy.slots.length > 0 ? policy.slots : null;
  const capacity = policyCapacity(policy);
  const quotaUsed = policy?.maxSlotsPerWeek && inst
    ? slotsUsedInWeek(bookings, inst.id, user.id, date, existing?.id) : 0;
  const hoursUsed = policy?.maxHoursPerDay && inst
    ? hoursUsedOnDay(bookings, inst.id, user.id, date, existing?.id) : 0;
  const myGroup = userGroupOf(effectiveRole(user));
  const horizon = policyAdvanceDays(policy, myGroup);
  const lastBookableDate = horizon !== undefined ? addDaysStr(todayStr, horizon) : '';
  const isPastDate = date < todayStr;
  // Politecnico closed that day: only booking managers may book or move a booking there
  // (an existing booking can still be shortened or cancelled). Server: enforce_closure_days.
  const closure = closureOn(date, bookingSettings);
  const closedForMe = !!closure && !canManageAllBookings;
  const needsApproval = !isManager && bookingNeedsApproval(policy, startHour, endHour, bookingSettings);
  // Approvers of pending bookings: booking managers and the instrument responsible.
  const canApprove = isManager || (!!inst?.responsibleUserId && inst.responsibleUserId === user.id);
  const seriesDays = !existing && policy?.multiDay
    ? buildSeriesDays({ from: date, until: bookUntil, startHour, endHour, skipWeekends, mode: seriesMode, settings: bookingSettings, skipClosures: !canManageAllBookings })
    : [];
  const isSeries = seriesDays.length > 1;
  // In a continuous series the end hour belongs to the LAST day, so it may be earlier than the start.
  const continuousSeries = isSeries && seriesMode === 'continuous';
  const firstStart = isSeries ? seriesDays[0].startHour : startHour;
  const firstEnd = isSeries ? seriesDays[0].endHour : endHour;
  const seriesConflictDay = isSeries
    ? seriesDays.find(d => isSlotFull(bookings, inst, instrumentId, d.date, d.startHour, d.endHour))?.date : undefined;
  const endOptions = [...slots.filter(s => continuousSeries ? s > bookingSettings.openStartHour + EPS : s > startHour + EPS), bookingSettings.openEndHour];

  // Fixed-slot instruments: snap the form to a real slot as soon as one is picked
  useEffect(() => {
    if (!fixedSlots) return;
    if (fixedSlots.some(s => Math.abs(s.start - startHour) < EPS && Math.abs(s.end - endHour) < EPS)) return;
    const free = fixedSlots.find(s => !isSlotFull(bookings, inst, inst!.id, date, s.start, s.end, existing?.id)) || fixedSlots[0];
    setStartHour(free.start);
    setEndHour(free.end);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrumentId, date, fixedSlots]);

  const conflict = (s: number, e: number) => isSlotFull(bookings, inst, instrumentId, date, s, e, existing?.id);

  const save = async () => {
    setError('');
    if (!existing && !permissions.canBook) { setError('Your role does not allow booking instruments.'); return; }
    if (!instrumentId) { setError('Select an instrument.'); return; }
    if (firstEnd <= firstStart) { setError('End time must be after start time.'); return; }
    if (!isManager && isPastDate) { setError('Cannot book a date in the past.'); return; }
    if (closure && closedForMe && !(existing && existing.date === date && startHour >= existing.startHour - EPS && endHour <= existing.endHour + EPS)) {
      setError(closureBookingError(date, closure)); return;
    }
    if (!isManager && !isBookableTime(policy, date, firstStart, firstEnd, todayStr, nowHour)) {
      setError(policy?.allowInProgress ? 'This slot has already ended.' : 'Cannot book a time in the past.'); return;
    }
    if (conflict(firstStart, firstEnd)) { setError(capacity > 1 ? `All ${capacity} seats are taken in that time range.` : 'Time conflict with an existing booking.'); return; }
    if (!isManager) {
      const policyError = validateBookingPolicy({
        instrument: inst, bookings, userId: user.id, role: effectiveRole(user), date, startHour: firstStart, endHour: firstEnd,
        today: todayStr, ignoreId: existing?.id,
      });
      if (policyError) { setError(policyError); return; }
    }
    if (isSeries) {
      if (!isManager) {
        for (const d of seriesDays) {
          if (lastBookableDate && d.date > lastBookableDate) { setError(`${formatDate(d.date)} is beyond your booking horizon (until ${formatDate(lastBookableDate)}).`); return; }
          const err = validateBookingPolicy({ instrument: inst, bookings, userId: user.id, role: effectiveRole(user), date: d.date, startHour: d.startHour, endHour: d.endHour, today: todayStr });
          if (err) { setError(`${formatDate(d.date)}: ${err}`); return; }
        }
      }
      if (seriesConflictDay) { setError(`${formatDate(seriesConflictDay)} is already taken at these hours.`); return; }
      setBusy(true);
      // All-or-nothing on the server (RLS + policy trigger on every day).
      const err = await addBookingSeries({ instrumentId, days: seriesDays, notes });
      setBusy(false);
      if (err) { setError(`Series refused — nothing was booked. ${err}`); return; }
      onClose();
      return;
    }
    setBusy(true);
    const fresh = await fetchBookingsForSlot(instrumentId, date);
    if (fresh === null) {
      setBusy(false); setError('Could not verify availability (connection problem). Please try again.'); return;
    }
    if (isSlotFull(fresh, inst, instrumentId, date, startHour, endHour, existing?.id)) {
      setBusy(false); setError(capacity > 1 ? 'Someone just took the last seat in that time range. Pick another time.' : 'Someone just booked an overlapping slot. Pick another time.'); return;
    }
    if (existing) updateBooking({ ...existing, instrumentId, date, startHour, endHour, notes });
    else addBooking({ instrumentId, userId: user.id, userName: user.name, date, startHour, endHour, notes, status: needsApproval ? 'pending' : 'confirmed' });
    setBusy(false);
    onClose();
  };

  const title = state.mode === 'create' ? 'New booking' : editing ? 'Edit booking' : 'Booking details';

  // Read-only details view
  if (existing && !editing) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-gray-900 font-manrope">{title}</h2>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"><X size={18} /></button>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{inst?.icon || '📋'}</span>
              <div>
                <p className="text-sm font-semibold text-gray-900 font-manrope">{inst?.name || existing.instrumentId}</p>
                {inst?.location && <p className="text-xs text-gray-500 font-manrope flex items-center gap-1"><MapPin size={11} />{inst.location}</p>}
              </div>
            </div>
            <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
              <p className="text-sm text-gray-700 font-manrope flex items-center gap-2"><Calendar size={14} className="text-gray-400" />{formatDate(existing.date)}</p>
              <p className="text-sm text-gray-700 font-manrope flex items-center gap-2"><Clock size={14} className="text-gray-400" />{formatTime(existing.startHour)} – {formatTime(existing.endHour)}{!isWorkingHour(existing.startHour, bookingSettings) && <span className="text-amber-600 text-xs flex items-center gap-0.5"><Moon size={11} /> extra hours</span>}</p>
              <p className="text-sm text-gray-700 font-manrope flex items-center gap-2"><UserIcon size={14} className="text-gray-400" />{isMine ? 'You' : existing.userName}</p>
              {existing.notes && <p className="text-sm text-gray-600 font-manrope pl-6">{existing.notes}</p>}
            </div>

            {existing.status === 'pending' && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                <p className="text-xs text-amber-800 font-manrope flex items-start gap-2">
                  <Hourglass size={14} className="shrink-0 mt-0.5" />
                  <span><strong>Pending authorization.</strong> Extra hours on {inst?.name || 'this instrument'} must be approved by the instrument responsible{inst?.responsibleUserId ? ` (${users.find(u => u.id === inst.responsibleUserId)?.name || '—'})` : ''} or a lab manager.</span>
                </p>
                {canApprove && (
                  <button onClick={() => { approveBooking(existing.id); onClose(); }} className="w-full py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold font-manrope hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1.5">
                    <CheckCircle2 size={15} /> Authorize this booking
                  </button>
                )}
              </div>
            )}

            {status !== 'past' && (
              <a
                href={googleCalendarUrl(existing, inst?.name || existing.instrumentId)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold font-manrope bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-colors"
              >
                <CalendarPlus size={14} /> Add to Google Calendar
              </a>
            )}

            {confirmingCancel ? (
              <div className="bg-red-50 border border-red-100 rounded-xl p-3">
                <p className="text-sm text-red-700 font-manrope mb-3">{isMine ? 'Cancel your booking?' : `Cancel ${existing.userName}'s booking?`}{existing.seriesId ? ' It is part of a multi-day series.' : ''}</p>
                <div className="flex gap-2 flex-wrap">
                  <button onClick={() => { removeBooking(existing.id); onClose(); }} className="flex-1 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold font-manrope hover:bg-red-700 transition-colors">{existing.seriesId ? 'Only this day' : 'Yes, cancel'}</button>
                  {existing.seriesId && (
                    <button onClick={() => { removeBookingSeries(existing.seriesId!); onClose(); }} className="flex-1 py-2 bg-red-700 text-white rounded-xl text-sm font-semibold font-manrope hover:bg-red-800 transition-colors">
                      Whole series ({bookings.filter(b => b.seriesId === existing.seriesId).length} days)
                    </button>
                  )}
                  <button onClick={() => setConfirmingCancel(false)} className="flex-1 py-2 bg-gray-100 text-gray-600 rounded-xl text-sm font-semibold font-manrope hover:bg-gray-200 transition-colors">Keep</button>
                </div>
              </div>
            ) : canModify ? (
              <div className="flex gap-2 pt-1">
                <button onClick={() => setEditing(true)} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-[#102C53] text-white rounded-xl text-sm font-semibold font-manrope hover:bg-[#1a3d6e] transition-colors"><Pencil size={15} /> Change</button>
                <button onClick={() => setConfirmingCancel(true)} className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-red-50 text-red-600 rounded-xl text-sm font-semibold font-manrope hover:bg-red-100 transition-colors"><Trash2 size={15} /> Cancel</button>
              </div>
            ) : isMine && status === 'current' ? (
              <div className="bg-blue-50 rounded-xl p-3 space-y-2">
                <p className="text-xs text-blue-700 font-manrope flex items-start gap-2">
                  <Clock size={14} className="shrink-0 mt-0.5" />
                  <span>This booking is in progress: you can only adjust when it ends (not before now). It can&rsquo;t be moved or cancelled.</span>
                </p>
                <div className="flex gap-2 items-center">
                  <select
                    value={newEnd}
                    onChange={e => { setNewEnd(Number(e.target.value)); setError(''); }}
                    className="flex-1 px-3 py-2 border border-blue-200 rounded-xl text-sm font-manrope bg-white outline-none"
                  >
                    {!extendOptions.some(h => Math.abs(h - existing.endHour) < EPS) && <option value={existing.endHour}>{formatTime(existing.endHour)} (current)</option>}
                    {extendOptions.map(h => <option key={h} value={h}>{formatTime(h)}{Math.abs(h - existing.endHour) < EPS ? ' (current)' : ''}</option>)}
                  </select>
                  <button
                    onClick={saveNewEnd}
                    disabled={newEnd === existing.endHour}
                    className="px-4 py-2 bg-[#102C53] text-white rounded-xl text-sm font-semibold font-manrope hover:bg-[#1a3d6e] transition-colors disabled:opacity-40"
                  >
                    Update end
                  </button>
                </div>
                {error && <p className="text-xs text-red-600 font-manrope">{error}</p>}
              </div>
            ) : isMine && status === 'past' ? (
              <p className="text-xs text-gray-400 font-manrope text-center pt-1">This booking has ended and can no longer be changed. Contact an admin if needed.</p>
            ) : (
              <p className="text-xs text-gray-400 font-manrope text-center pt-1">You can only change your own bookings.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Create / edit form
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-bold text-gray-900 font-manrope">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"><X size={18} /></button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">Instrument</label>
            {existing ? (
              <div className="w-full px-3 py-2.5 border border-gray-200 bg-gray-50 rounded-xl text-sm font-manrope text-gray-700 flex items-center gap-2">
                <span>{inst?.icon}</span> {inst?.name || existing.instrumentId}
              </div>
            ) : (
              <select
                value={instrumentId}
                onChange={e => setInstrumentId(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-manrope focus:ring-2 focus:ring-[#4DC9FF] outline-none bg-white"
              >
                <option value="">Select an instrument…</option>
                {bookableInstruments.map(i => <option key={i.id} value={i.id}>{i.icon} {i.name}</option>)}
                {(() => {
                  // Instruments the user is not certified for: listed but
                  // not selectable, so nobody wonders where they went.
                  const locked = instruments.filter(i => !bookableInstruments.includes(i));
                  return locked.length > 0 && (
                    <optgroup label="Training required — ask the responsible">
                      {locked.map(i => <option key={i.id} value={i.id} disabled>🔒 {i.name}</option>)}
                    </optgroup>
                  );
                })()}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">Date</label>
            <input
              type="date"
              value={date}
              min={todayStr}
              max={!isManager && lastBookableDate ? lastBookableDate : undefined}
              onChange={e => setDate(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-manrope focus:ring-2 focus:ring-[#4DC9FF] outline-none"
            />
          </div>

          {fixedSlots ? (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">Slot</label>
              <div className="grid grid-cols-2 gap-2">
                {fixedSlots.map(s => {
                  const occupants = seatsTaken(bookings, inst!.id, date, s.start, s.end, existing?.id);
                  const full = occupants.length >= capacity;
                  const ended = !isManager && !isBookableTime(policy, date, s.start, s.end, todayStr, nowHour);
                  const selected = Math.abs(s.start - startHour) < EPS && Math.abs(s.end - endHour) < EPS;
                  const blocked = (full && !isManager) || ended;
                  return (
                    <button
                      key={`${s.start}-${s.end}`}
                      type="button"
                      disabled={blocked}
                      onClick={() => { setStartHour(s.start); setEndHour(s.end); setError(''); }}
                      className={`px-3 py-2.5 rounded-xl text-sm font-manrope border-2 transition-all ${
                        selected ? 'border-[#102C53] bg-[#102C53]/5 font-semibold text-gray-900'
                          : blocked ? 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed'
                            : 'border-gray-200 hover:border-gray-300 text-gray-700'
                      }`}
                      title={occupants.length ? occupants.map(o => o.userName).join(', ') : ended ? 'Already ended' : undefined}
                    >
                      {slotLabel(s)}
                      {capacity > 1 ? (
                        <span className={`block text-[10px] font-normal truncate ${full ? '' : 'text-gray-400'}`}>
                          {ended ? 'ended' : full ? 'Full' : `${occupants.length}/${capacity} seats`}{occupants.length > 0 && !full ? ` · ${occupants.map(o => o.userName.split(' ')[0]).join(', ')}` : ''}
                        </span>
                      ) : (
                        occupants[0] ? <span className="block text-[10px] font-normal truncate">{occupants[0].userName}</span>
                          : ended ? <span className="block text-[10px] font-normal">ended</span> : null
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 space-y-1">
                {policy?.maxSlotsPerWeek && (
                  <p className={`text-[11px] font-manrope ${quotaUsed >= policy.maxSlotsPerWeek ? 'text-red-600 font-medium' : 'text-gray-400'}`}>
                    {quotaUsed} of {policy.maxSlotsPerWeek} slots used in the week of {formatDate(weekStart(date))}.
                  </p>
                )}
                {lastBookableDate && (
                  <p className="text-[11px] text-gray-400 font-manrope">Bookable up to {formatDate(lastBookableDate)} ({horizon} days ahead for {userGroupLabel[myGroup].toLowerCase()}).</p>
                )}
                {capacity > 1 && <p className="text-[11px] text-gray-400 font-manrope">{capacity} seats per slot.</p>}
                {policy?.note && <p className="text-[11px] text-gray-500 font-manrope">{policy.note}</p>}
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">Start{continuousSeries ? <span className="text-gray-400 font-normal"> (first day)</span> : ''}</label>
              <select
                value={startHour}
                onChange={e => { const v = Number(e.target.value); setStartHour(v); if (!continuousSeries && endHour <= v) setEndHour(Math.min(v + step, bookingSettings.openEndHour)); }}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-manrope focus:ring-2 focus:ring-[#4DC9FF] outline-none"
              >
                {slots.map(h => <option key={h} value={h}>{formatTime(h)}{isWorkingHour(h, bookingSettings) ? '' : ' (extra)'}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">End{continuousSeries ? <span className="text-gray-400 font-normal"> (last day)</span> : ''}</label>
              <select
                value={endHour}
                onChange={e => setEndHour(Number(e.target.value))}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-manrope focus:ring-2 focus:ring-[#4DC9FF] outline-none"
              >
                {endOptions.map(h => <option key={h} value={h}>{formatTime(h)}</option>)}
              </select>
            </div>
          </div>
          )}

          {!fixedSlots && !continuousSeries && isExtraHours(startHour, endHour, bookingSettings) && (
            <div className="bg-amber-50 text-amber-700 px-3 py-2 rounded-xl text-xs font-manrope flex items-center gap-1.5">
              <Moon size={13} /> Outside working hours ({formatTime(bookingSettings.workStartHour)}–{formatTime(bookingSettings.workEndHour)}).
              {needsApproval && <span className="font-semibold"> The booking will be pending until the instrument responsible authorizes it.</span>}
            </div>
          )}

          {!fixedSlots && inst && (() => {
            const rules = describeBookingPolicy(policy, myGroup);
            if (rules.length === 0 && !policy?.note) return null;
            return (
              <div className="bg-gray-50 rounded-xl px-3 py-2 space-y-0.5">
                {rules.map(r => <p key={r} className="text-[11px] text-gray-500 font-manrope">• {r}</p>)}
                {policy?.maxHoursPerDay ? <p className={`text-[11px] font-manrope ${hoursUsed + (endHour - startHour) > policy.maxHoursPerDay + EPS ? 'text-red-600 font-medium' : 'text-gray-400'}`}>{hoursUsed} h already booked on {formatDate(date)}; this booking adds {endHour - startHour} h.</p> : null}
                {policy?.note && <p className="text-[11px] text-gray-500 font-manrope">{policy.note}</p>}
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1 font-manrope">Notes</label>
            <input
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="e.g., IF imaging PHOENIX chips"
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-manrope focus:ring-2 focus:ring-[#4DC9FF] outline-none"
            />
          </div>

          {!existing && policy?.multiDay && !fixedSlots && (
            <MultiDayFields
              from={date} until={bookUntil} onUntil={setBookUntil}
              skipWeekends={skipWeekends} onSkipWeekends={setSkipWeekends}
              mode={seriesMode} onMode={setSeriesMode}
              days={seriesDays} conflictDay={seriesConflictDay}
              maxUntil={!isManager ? lastBookableDate : ''} startHour={startHour} endHour={endHour} settings={bookingSettings}
            />
          )}

          {closure && (
            <div className="bg-red-50 border border-red-200 text-red-800 px-3 py-2 rounded-xl text-xs font-manrope">
              <strong>Politecnico closed on {formatDate(date)}{closure.label ? ` — ${closure.label}` : ''}.</strong> The building cannot be entered{closedForMe ? ', so this day cannot be booked.' : '. As a booking manager you can still book it, for authorised access only.'}
            </div>
          )}

          {error && <div className="bg-red-50 text-red-600 px-3 py-2 rounded-xl text-xs font-manrope">{error}</div>}

          <div className="flex gap-2">
            {existing && <button onClick={() => { setEditing(false); setError(''); }} className="px-4 py-3 bg-gray-100 text-gray-600 rounded-xl text-sm font-semibold font-manrope hover:bg-gray-200 transition-colors">Back</button>}
            <button
              onClick={save}
              disabled={busy || firstEnd <= firstStart || !instrumentId || Boolean(seriesConflictDay)}
              className="flex-1 py-3 bg-[#102C53] text-white rounded-xl font-semibold text-sm font-manrope hover:bg-[#1a3d6e] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {busy ? (isSeries ? 'Booking every day…' : 'Checking availability…') : existing ? 'Save changes' : isSeries ? `Book ${seriesDays.length} days` : needsApproval ? 'Request booking' : 'Confirm booking'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type CalendarView = 'day' | 'week';
const CALENDAR_VIEW_KEY = 'mimic-lab-calendar-view';

/** Day / Week segmented control shared by both calendars. */
function CalendarViewToggle({ view, onChange }: { view: CalendarView; onChange: (v: CalendarView) => void }) {
  const btn = (v: CalendarView, Icon: typeof CalendarDays, label: string) => (
    <button
      onClick={() => onChange(v)}
      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium font-manrope transition-colors ${view === v ? 'bg-white text-[#102C53] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
      aria-pressed={view === v}
    >
      <Icon size={12} /> {label}
    </button>
  );
  return (
    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-gray-100" role="group" aria-label="Calendar view">
      {btn('day', Rows3, 'Day')}
      {btn('week', CalendarDays, 'Week')}
    </div>
  );
}

const ROW_PX = 30; // height of one instrument row in the day overview

/**
 * Day overview: one row per instrument, one column per hour — "what is free
 * today at 14:00?" at a glance (asked by the beta testers). Filter by
 * category, step through the days. Click an empty stretch of a row to book
 * that instrument at that hour; click a booking to open it.
 */
function DailyOverview({ bookings, instruments, user, bookingSettings, view, onViewChange }: {
  bookings: Booking[]; instruments: Instrument[]; user: LabUser; bookingSettings: BookingSettings;
  view: CalendarView; onViewChange: (v: CalendarView) => void;
}) {
  const now = new Date();
  const todayStr = localDateStr(now);
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const [dayOffset, setDayOffset] = useState(0);
  // 'All' | '★' (my favourites) | a category name
  const [category, setCategory] = useState<string>('All');
  const [preset, setPreset] = useState<RangePreset>('open');
  const [onlyBooked, setOnlyBooked] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);   // show only the user's own bookings
  const [modal, setModal] = useState<ModalState | null>(null);
  const isMobile = useMediaQuery('(max-width: 640px)');
  const { favoriteInstrumentIds, setCurrentPage, canManageAllBookings } = useLabContext();

  const day = useMemo(() => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + dayOffset); return d; }, [dayOffset]);
  const ds = localDateStr(day);
  const isToday = ds === todayStr;
  const closedDay = closureOn(ds, bookingSettings);

  const [rangeStart, rangeEnd] = preset === 'work'
    ? [Math.floor(bookingSettings.workStartHour), Math.ceil(bookingSettings.workEndHour)]
    : preset === 'all'
      ? [0, 24]
      : [Math.floor(bookingSettings.openStartHour), Math.ceil(bookingSettings.openEndHour)];
  const span = rangeEnd - rangeStart;
  const hourMarks = Array.from({ length: span + 1 }, (_, i) => rangeStart + i);
  const pct = (h: number) => `${((h - rangeStart) / span) * 100}%`;

  const dayBookings = useMemo(() => bookings.filter(b => b.date === ds && (!onlyMine || b.userId === user.id)), [bookings, ds, onlyMine, user.id]);
  const myDayCount = useMemo(() => bookings.filter(b => b.date === ds && b.userId === user.id).length, [bookings, ds, user.id]);
  const bookedIds = useMemo(() => new Set(dayBookings.map(b => b.instrumentId)), [dayBookings]);

  // Categories present among the instruments, in the canonical order
  const categories = useMemo(() => {
    const present = new Set(instruments.map(i => i.category));
    const ordered = instrumentCategories.filter(c => present.has(c)) as string[];
    const extra = Array.from(present).filter(c => !ordered.includes(c)).sort();
    return [...ordered, ...extra];
  }, [instruments]);

  const rows = useMemo(() => instruments
    .filter(i => category === 'All' || (category === '★' ? favoriteInstrumentIds.includes(i.id) : i.category === category))
    .filter(i => !onlyBooked || bookedIds.has(i.id))
    .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || a.name.localeCompare(b.name)),
    [instruments, category, onlyBooked, bookedIds, categories, favoriteInstrumentIds]);

  const colorOf = useMemo(() => {
    const map = new Map<string, string>();
    instruments.forEach((i, idx) => map.set(i.id, INSTRUMENT_PALETTE[idx % INSTRUMENT_PALETTE.length]));
    return map;
  }, [instruments]);

  const slotStep = bookingSettings.slotMinutes / 60;
  const snap = (h: number) => Math.round((Math.floor(h / slotStep) * slotStep) * 100) / 100;
  const clickRow = (e: React.MouseEvent<HTMLDivElement>, inst: Instrument) => {
    if (closedDay && !canManageAllBookings) return;   // Politecnico closed (the banner above says why)
    const r = e.currentTarget.getBoundingClientRect();
    const raw = rangeStart + ((e.clientX - r.left) / r.width) * span;
    const h = Math.min(Math.max(snap(raw), bookingSettings.openStartHour), bookingSettings.openEndHour - slotStep);
    setModal({ mode: 'create', date: ds, startHour: h, endHour: Math.min(h + 1, bookingSettings.openEndHour), instrumentId: inst.id });
  };

  const presetLabels: Record<RangePreset, string> = {
    work: `Work ${formatTime(bookingSettings.workStartHour)}–${formatTime(bookingSettings.workEndHour)}`,
    open: `Open ${formatTime(bookingSettings.openStartHour)}–${formatTime(bookingSettings.openEndHour)}`,
    all: 'All hours',
  };
  const dayLabel = day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const labelW = isMobile ? 'w-[96px]' : 'w-[180px]';

  let lastCategory = '';
  return (
    <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2">
          <Calendar size={16} className="text-[#102C53]" />
          Day Overview
          <span className="text-xs font-normal text-gray-400">{dayBookings.length} booking{dayBookings.length !== 1 ? 's' : ''}</span>
        </h2>
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarViewToggle view={view} onChange={onViewChange} />
          <select
            value={preset}
            onChange={e => setPreset(e.target.value as RangePreset)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium font-manrope bg-gray-100 text-gray-600 border-0 outline-none cursor-pointer hover:bg-gray-200"
          >
            {(['work', 'open', 'all'] as RangePreset[]).map(p => <option key={p} value={p}>{presetLabels[p]}</option>)}
          </select>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setDayOffset(o => o - 1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600" aria-label="Previous day"><ChevronLeft size={16} /></button>
            <button onClick={() => setDayOffset(0)} className={`px-3 py-1.5 rounded-lg text-xs font-medium font-manrope transition-colors ${dayOffset === 0 ? 'bg-[#102C53] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>Today</button>
            <button onClick={() => setDayOffset(o => o + 1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600" aria-label="Next day"><ChevronRight size={16} /></button>
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-500 font-manrope mb-3">{dayLabel}</p>
      {closedDay && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-3 py-2 text-xs font-manrope mb-3">
          <strong>Politecnico closed{closedDay.label ? ` — ${closedDay.label}` : ''}.</strong> The building cannot be entered{canManageAllBookings ? '. As a booking manager you can still book, for authorised access only.' : ', so nothing can be booked on this day.'}
        </div>
      )}

      {/* Category filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 scrollbar-hide">
        {['All', '★', ...categories].map(c => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium font-manrope whitespace-nowrap transition-all flex items-center gap-1 ${
              category === c ? (c === '★' ? 'bg-amber-400 text-white' : 'bg-[#102C53] text-white')
                : c === '★' ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            title={c === '★' ? 'My favourite instruments (star them on the Instruments page)' : undefined}
          >
            {c === '★' ? <><Star size={12} fill={category === '★' ? 'currentColor' : 'none'} /> Favourites{favoriteInstrumentIds.length ? ` (${favoriteInstrumentIds.length})` : ''}</> : c === 'All' ? 'All categories' : c}
          </button>
        ))}
        <button
          onClick={() => setOnlyMine(v => !v)}
          aria-pressed={onlyMine}
          title={onlyMine ? 'Showing only your bookings — click to show everyone' : 'Show only your bookings'}
          className={`ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium font-manrope whitespace-nowrap transition-all border ${onlyMine ? 'bg-[#102C53] text-white border-transparent' : 'bg-white text-[#102C53] border-[#102C53]/40 hover:bg-[#102C53]/5'}`}
        >
          <span className={`w-3 h-3 rounded-sm shrink-0 ${onlyMine ? 'bg-white/90' : 'bg-gray-400 ring-2 ring-inset ring-white'}`} />
          Your bookings{myDayCount ? ` (${myDayCount})` : ''}
        </button>
        <label className="flex items-center gap-1.5 text-[11px] text-gray-500 font-manrope whitespace-nowrap cursor-pointer pl-2">
          <input type="checkbox" checked={onlyBooked} onChange={e => setOnlyBooked(e.target.checked)} className="rounded" /> Only booked
        </label>
      </div>

      <div className="overflow-x-auto">
        <div className={isMobile ? 'min-w-[560px]' : 'min-w-[820px]'}>
          {/* Hour header */}
          <div className="flex border-b border-gray-100 pb-1">
            <div className={`${labelW} shrink-0`} />
            <div className="flex-1 relative h-4">
              {hourMarks.map(h => (
                <div key={h} className="absolute text-[10px] font-mono text-gray-400 -translate-x-1/2" style={{ left: pct(h) }}>{h < 24 ? formatTime(h) : ''}</div>
              ))}
            </div>
          </div>

          {rows.length === 0 && (
            <p className="text-xs text-gray-400 font-manrope py-6 text-center">
              {category === '★' && favoriteInstrumentIds.length === 0
                ? <>No favourites yet. Go to <button type="button" onClick={() => setCurrentPage('instruments')} className="underline text-[#102C53]">Instruments</button> and click the ☆ star on a card (or next to the instrument name) to add it here.</>
                : <>No instrument{onlyBooked ? ' booked' : ''} in this category.</>}
            </p>
          )}

          {rows.map(inst => {
            const showCat = category === 'All' && inst.category !== lastCategory;
            lastCategory = inst.category;
            const layout = layoutDayEvents(dayBookings.filter(b => b.instrumentId === inst.id));
            const lanes = Math.max(1, ...layout.map(l => l.lanes));
            const rowH = ROW_PX * (lanes > 1 ? Math.min(lanes, 3) : 1);
            const color = colorOf.get(inst.id) || '#64748b';
            return (
              <div key={inst.id}>
                {showCat && <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 font-manrope pt-2 pb-0.5">{inst.category}</div>}
                <div className="flex border-t border-gray-100" style={{ height: rowH }}>
                  <div className={`${labelW} shrink-0 flex items-center gap-1.5 pr-2 text-xs font-manrope text-gray-800 truncate`} title={inst.name}>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span className="truncate">{inst.icon} {inst.name}</span>
                  </div>
                  <div
                    className="flex-1 relative cursor-pointer hover:bg-[#102C53]/[0.03]"
                    onClick={e => clickRow(e, inst)}
                    title="Click to book this instrument at this hour"
                  >
                    {/* hour bands */}
                    {hourMarks.slice(0, -1).map(h => (
                      <div key={h} className={`absolute top-0 bottom-0 border-l border-gray-100 ${isWorkingHour(h, bookingSettings) ? '' : 'bg-amber-50/50'}`} style={{ left: pct(h), width: `${100 / span}%` }} />
                    ))}
                    {/* now line */}
                    {isToday && nowHour >= rangeStart && nowHour <= rangeEnd && (
                      <div className="absolute top-0 bottom-0 border-l border-red-500 z-20 pointer-events-none" style={{ left: pct(nowHour) }} />
                    )}
                    {/* bookings */}
                    {layout.map(({ ev, lane, lanes: n }) => {
                      const start = Math.max(ev.startHour, rangeStart);
                      const end = Math.min(ev.endHour, rangeEnd);
                      if (end <= start) return null;
                      const isMine = ev.userId === user.id;
                      const pending = ev.status === 'pending';
                      const laneH = rowH / Math.min(n, 3);
                      return (
                        <div
                          key={ev.id}
                          onClick={e => { e.stopPropagation(); setModal({ mode: 'view', booking: ev }); }}
                          title={`${inst.name} · ${ev.userName} · ${formatTime(ev.startHour)}–${formatTime(ev.endHour)}${ev.notes ? ' · ' + ev.notes : ''}${pending ? ' · PENDING AUTHORIZATION' : ''}`}
                          className="absolute rounded-md px-1.5 text-white text-[10px] font-semibold font-manrope leading-none flex items-center overflow-hidden shadow-sm hover:brightness-105 z-10 cursor-pointer"
                          style={{
                            left: `calc(${pct(start)} + 1px)`,
                            width: `calc(${((end - start) / span) * 100}% - 2px)`,
                            top: (lane % 3) * laneH + 2,
                            height: laneH - 4,
                            backgroundColor: color,
                            backgroundImage: pending ? 'repeating-linear-gradient(135deg, rgba(255,255,255,0.35) 0 4px, transparent 4px 9px)' : undefined,
                            boxShadow: isMine ? 'inset 0 0 0 2px rgba(255,255,255,0.9)' : undefined,
                          }}
                        >
                          <span className="truncate">{pending ? '⏳ ' : ''}{isMine ? 'You' : ev.userName}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3 mt-3 text-[10px] text-gray-500 font-manrope flex-wrap">
        <button type="button" onClick={() => setOnlyMine(v => !v)} aria-pressed={onlyMine} className={`flex items-center gap-1 rounded px-1 -mx-1 hover:bg-gray-100 ${onlyMine ? 'text-[#102C53] font-semibold' : ''}`} title="Your bookings have a white inner border · click to show only yours">
          <span className="w-3 h-3 rounded-sm bg-gray-400 ring-2 ring-inset ring-white" /> Your bookings (white border){onlyMine ? ' · only yours shown' : ''}
        </button>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-200" /> Outside working hours</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-gray-400" style={{ backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.5) 0 2px, transparent 2px 4px)' }} /> Pending authorization</span>
        <span className="flex items-center gap-1"><span className="w-0.5 h-3 bg-red-500" /> Now</span>
        <span className="ml-auto text-gray-400">Click a free stretch to book · click a booking for details</span>
      </div>

      {modal && <BookingModal state={modal} onClose={() => setModal(null)} />}
    </div>
  );
}

function WeeklyCalendar({ bookings, instruments, user, bookingSettings, view, onViewChange }: {
  bookings: Booking[]; instruments: Instrument[]; user: LabUser; bookingSettings: BookingSettings;
  view: CalendarView; onViewChange: (v: CalendarView) => void;
}) {
  const { updateBooking, canManageBookingsOf, canManageAllBookings } = useLabContext();
  // Politecnico closed: only booking managers may book or move a booking onto that day
  const closedFor = (ds: string) => canManageAllBookings ? undefined : closureOn(ds, bookingSettings);
  const [weekOffset, setWeekOffset] = useState(0);
  const [activeInstruments, setActiveInstruments] = useState<Set<string>>(new Set()); // empty = all
  const [onlyMine, setOnlyMine] = useState(false);   // show only the user's own bookings
  const [preset, setPreset] = useState<RangePreset>('open');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [drag, setDragState] = useState<DragState | null>(null);
  // Why a drop was refused (shown for a few seconds above the grid)
  const [dropError, setDropError] = useState<string | null>(null);
  useEffect(() => {
    if (!dropError) return;
    const t = setTimeout(() => setDropError(null), 5000);
    return () => clearTimeout(t);
  }, [dropError]);
  const dragRef = useRef<DragState | null>(null);
  const setDrag = (d: DragState | null) => { dragRef.current = d; setDragState(d); };

  // On phones: 3-day view starting from today, tap-based interactions
  // (drag conflicts with touch scrolling), narrower time axis.
  const isMobile = useMediaQuery('(max-width: 640px)');
  const daysToShow = isMobile ? 3 : 7;

  const now = new Date();
  const todayStr = localDateStr(now);
  const nowHour = now.getHours() + now.getMinutes() / 60;

  const colorOf = useMemo(() => {
    const map = new Map<string, string>();
    instruments.forEach((i, idx) => map.set(i.id, INSTRUMENT_PALETTE[idx % INSTRUMENT_PALETTE.length]));
    return map;
  }, [instruments]);

  const rangeStartDate = useMemo(() => {
    if (isMobile) { const s = new Date(); s.setHours(12, 0, 0, 0); s.setDate(s.getDate() + weekOffset * 3); return s; }
    const s = startOfWeek(new Date()); s.setDate(s.getDate() + weekOffset * 7); return s;
  }, [weekOffset, isMobile]);
  const days = useMemo(() => Array.from({ length: daysToShow }, (_, i) => { const d = new Date(rangeStartDate); d.setDate(rangeStartDate.getDate() + i); return d; }), [rangeStartDate, daysToShow]);

  // Visible time range, inspired by Agora's presets (Work day / Compact / All hours)
  const [rangeStart, rangeEnd] = preset === 'work'
    ? [Math.floor(bookingSettings.workStartHour), Math.ceil(bookingSettings.workEndHour)]
    : preset === 'all'
      ? [0, 24]
      : [Math.floor(bookingSettings.openStartHour), Math.ceil(bookingSettings.openEndHour)];
  const hourMarks = Array.from({ length: rangeEnd - rangeStart + 1 }, (_, i) => rangeStart + i);
  const gridHeight = (rangeEnd - rangeStart) * HOUR_PX;

  const showAll = activeInstruments.size === 0;
  const visibleBookings = bookings.filter(b => (showAll || activeInstruments.has(b.instrumentId)) && (!onlyMine || b.userId === user.id));
  const myCount = useMemo(() => bookings.filter(b => b.userId === user.id && days.some(d => localDateStr(d) === b.date)).length, [bookings, user.id, days]);

  const slotStep = bookingSettings.slotMinutes / 60;
  const minH = bookingSettings.openStartHour;
  const maxH = bookingSettings.openEndHour;
  const snap = (h: number) => Math.round((Math.round(h / slotStep) * slotStep) * 100) / 100;
  const clamp = (h: number, lo: number, hi: number) => Math.min(Math.max(h, lo), hi);
  const conflictFor = (instrumentId: string, date: string, s: number, e: number, excludeId: string) =>
    isSlotFull(bookings, instruments.find(i => i.id === instrumentId), instrumentId, date, s, e, excludeId);

  const colTopFromChild = (el: HTMLElement): number => {
    const col = el.closest('[data-daycol]') as HTMLElement | null;
    return col ? col.getBoundingClientRect().top : 0;
  };

  const startCreate = (e: React.PointerEvent<HTMLDivElement>, ds: string) => {
    if (e.button !== 0) return;
    const closed = closedFor(ds);
    if (closed) { setDropError(closureBookingError(ds, closed)); return; }
    const colTop = e.currentTarget.getBoundingClientRect().top;
    const h = clamp(snap(rangeStart + (e.clientY - colTop) / HOUR_PX), minH, maxH - slotStep);
    setDrag({ kind: 'create', date: ds, colTop, anchor: h, start: h, end: Math.min(h + slotStep, maxH), moved: false });
  };
  // Mobile: a plain tap opens the create form (dragging would fight with scrolling).
  const tapCreate = (e: React.MouseEvent<HTMLDivElement>, ds: string) => {
    const closed = closedFor(ds);
    if (closed) { setDropError(closureBookingError(ds, closed)); return; }
    const colTop = e.currentTarget.getBoundingClientRect().top;
    const h = clamp(snap(rangeStart + (e.clientY - colTop) / HOUR_PX), minH, maxH - slotStep);
    setModal({ mode: 'create', date: ds, startHour: h, endHour: Math.min(h + 1, maxH) });
  };
  const ceilSlot = (h: number) => Math.min(Math.ceil((h - EPS) / slotStep) * slotStep, maxH);
  // Lowest start/end a NON-manager may drag a booking to. Managers (admins) are free.
  const dragBounds = (ev: Booking) => {
    const free = canManageBookingsOf(ev.instrumentId) || ev.date !== todayStr;
    const low = free ? minH : ceilSlot(nowHour);
    return { lowStart: low, lowEnd: low };
  };

  const startMove = (e: React.PointerEvent<HTMLDivElement>, ev: Booking) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const colTop = colTopFromChild(e.currentTarget);
    const pointerH = rangeStart + (e.clientY - colTop) / HOUR_PX;
    const { lowStart, lowEnd } = dragBounds(ev);
    setDrag({ kind: 'move', booking: ev, date: ev.date, colTop, grab: pointerH - ev.startHour, dur: ev.endHour - ev.startHour, lowStart, lowEnd, start: ev.startHour, end: ev.endHour, moved: false });
  };
  const startResize = (e: React.PointerEvent<HTMLDivElement>, ev: Booking, edge: 'top' | 'bottom') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const colTop = colTopFromChild(e.currentTarget);
    const { lowStart, lowEnd } = dragBounds(ev);
    setDrag({ kind: edge === 'top' ? 'resize-top' : 'resize-bottom', booking: ev, date: ev.date, colTop, lowStart, lowEnd, start: ev.startHour, end: ev.endHour, moved: false });
  };

  const dragActive = drag !== null;
  useEffect(() => {
    if (!dragActive) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      const raw = rangeStart + (e.clientY - d.colTop) / HOUR_PX;
      if (d.kind === 'create') {
        const cur = clamp(snap(raw), minH, maxH);
        let start = Math.min(d.anchor, cur), end = Math.max(d.anchor, cur);
        if (end - start < slotStep - EPS) end = Math.min(start + slotStep, maxH);
        setDrag({ ...d, start, end, moved: d.moved || Math.abs(cur - d.anchor) > EPS });
      } else if (d.kind === 'move') {
        // Horizontal: the day column under the pointer (move across days).
        // Non-managers cannot drop into the past; today keeps the "not before now" floor.
        let date = d.date, lowStart = d.lowStart, lowEnd = d.lowEnd;
        const colEl = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.hasAttribute('data-daycol'));
        const overDate = colEl?.getAttribute('data-daycol');
        const mgr = canManageBookingsOf(d.booking.instrumentId);
        if (overDate && overDate !== d.date && (mgr || overDate >= todayStr)) {
          date = overDate;
          const low = mgr || overDate !== todayStr ? minH : ceilSlot(nowHour);
          lowStart = low; lowEnd = low;
        }
        const ns = clamp(snap(raw - d.grab), lowStart, maxH - d.dur);
        setDrag({ ...d, date, lowStart, lowEnd, start: ns, end: ns + d.dur, moved: d.moved || Math.abs(ns - d.booking.startHour) > EPS || date !== d.booking.date });
      } else if (d.kind === 'resize-top') {
        const ns = clamp(snap(raw), d.lowStart, d.end - slotStep);
        setDrag({ ...d, start: ns, moved: d.moved || Math.abs(ns - d.booking.startHour) > EPS });
      } else {
        const ne = clamp(snap(raw), Math.max(d.start + slotStep, d.lowEnd), maxH);
        setDrag({ ...d, end: ne, moved: d.moved || Math.abs(ne - d.booking.endHour) > EPS });
      }
    };
    const onUp = () => {
      const d = dragRef.current; setDrag(null);
      if (!d) return;
      if (d.kind === 'create') { setModal({ mode: 'create', date: d.date, startHour: d.start, endHour: d.end }); return; }
      if (!d.moved) { setModal({ mode: 'view', booking: d.booking }); return; }
      const b = d.booking;
      if (d.end - d.start < slotStep - EPS) return;
      const inst = instruments.find(i => i.id === b.instrumentId);
      // Don't block on past time when editing an existing booking: it may already
      // be in the past (earlier today) and the user still wants to adjust it.
      if (conflictFor(b.instrumentId, d.date, d.start, d.end, b.id)) {
        setDropError(policyCapacity(inst?.bookingPolicy) > 1 ? 'No seat left in that time range.' : 'That time overlaps an existing booking.'); return;
      }
      // Fixed-slot instruments cannot be dragged to an arbitrary time
      const pol = inst?.bookingPolicy;
      if (pol?.slots?.length && !pol.slots.some(s => Math.abs(s.start - d.start) < EPS && Math.abs(s.end - d.end) < EPS)) {
        setDropError(`${inst?.name || 'This instrument'} is bookable only in its fixed slots.`); return;
      }
      if (!canManageBookingsOf(b.instrumentId)) {
        const err = validateBookingPolicy({ instrument: inst, bookings, userId: b.userId, role: effectiveRole(user), date: d.date, startHour: d.start, endHour: d.end, today: todayStr, ignoreId: b.id });
        if (err) { setDropError(err); return; }
      }
      // Closure day: a booking already there may only be shortened, nothing can be moved onto it
      const closed = closedFor(d.date);
      if (closed && !(d.date === b.date && d.start >= b.startHour - EPS && d.end <= b.endHour + EPS)) { setDropError(closureBookingError(d.date, closed)); return; }
      updateBooking({ ...b, date: d.date, startHour: d.start, endHour: d.end });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragActive]);

  const bookedInstrumentIds = useMemo(() => new Set(bookings.map(b => b.instrumentId)), [bookings]);
  const filterInstruments = instruments.filter(i => bookedInstrumentIds.has(i.id));

  const toggleInstrument = (id: string) => {
    setActiveInstruments(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const weekRangeLabel = `${days[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${days[days.length - 1].toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const weekBookingCount = days.reduce((acc, d) => acc + visibleBookings.filter(b => b.date === localDateStr(d)).length, 0);

  const presetLabels: Record<RangePreset, string> = {
    work: `Work ${formatTime(bookingSettings.workStartHour)}–${formatTime(bookingSettings.workEndHour)}`,
    open: `Open ${formatTime(bookingSettings.openStartHour)}–${formatTime(bookingSettings.openEndHour)}`,
    all: 'All hours',
  };

  return (
    <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2">
          <Calendar size={16} className="text-[#102C53]" />
          Weekly Calendar
          <span className="text-xs font-normal text-gray-400">{weekBookingCount} booking{weekBookingCount !== 1 ? 's' : ''}</span>
        </h2>
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarViewToggle view={view} onChange={onViewChange} />
          <select
            value={preset}
            onChange={e => setPreset(e.target.value as RangePreset)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium font-manrope bg-gray-100 text-gray-600 border-0 outline-none cursor-pointer hover:bg-gray-200"
          >
            {(['work', 'open', 'all'] as RangePreset[]).map(p => <option key={p} value={p}>{presetLabels[p]}</option>)}
          </select>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setWeekOffset(o => o - 1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"><ChevronLeft size={16} /></button>
            <button onClick={() => setWeekOffset(0)} className={`px-3 py-1.5 rounded-lg text-xs font-medium font-manrope transition-colors ${weekOffset === 0 ? 'bg-[#102C53] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>Today</button>
            <button onClick={() => setWeekOffset(o => o + 1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"><ChevronRight size={16} /></button>
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-500 font-manrope mb-3">{weekRangeLabel}</p>

      {/* Instrument filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2 scrollbar-hide">
          <button
            onClick={() => setOnlyMine(v => !v)}
            aria-pressed={onlyMine}
            title={onlyMine ? 'Showing only your bookings — click to show everyone' : 'Show only your bookings'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium font-manrope whitespace-nowrap transition-all border ${onlyMine ? 'bg-[#102C53] text-white border-transparent' : 'bg-white text-[#102C53] border-[#102C53]/40 hover:bg-[#102C53]/5'}`}
          >
            <span className={`w-3 h-3 rounded-sm shrink-0 ${onlyMine ? 'bg-white/90' : 'bg-gray-400 ring-2 ring-inset ring-white'}`} />
            Your bookings{myCount ? ` (${myCount})` : ''}
          </button>
          <span className="w-px bg-gray-200 my-1 shrink-0" />
          {filterInstruments.length > 0 && <>
          <button
            onClick={() => setActiveInstruments(new Set())}
            className={`px-3 py-1.5 rounded-full text-xs font-medium font-manrope whitespace-nowrap transition-all ${showAll ? 'bg-[#102C53] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            All instruments
          </button>
          {filterInstruments.map(inst => {
            const active = activeInstruments.has(inst.id);
            return (
              <button
                key={inst.id}
                onClick={() => toggleInstrument(inst.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium font-manrope whitespace-nowrap transition-all border ${active ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                style={active ? { backgroundColor: colorOf.get(inst.id) } : undefined}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: active ? '#fff' : colorOf.get(inst.id) }} />
                {inst.icon} {inst.name}
              </button>
            );
          })}
          </>}
      </div>

      {/* Time-grid week view */}
      <div className="overflow-x-auto">
        <div className={isMobile ? '' : 'min-w-[820px]'}>
          {/* Day headers */}
          <div className="flex border-b border-gray-100">
            <div className={`${isMobile ? 'w-[40px]' : 'w-[52px]'} shrink-0`} />
            {days.map(d => {
              const isToday = localDateStr(d) === todayStr;
              const closed = closureOn(localDateStr(d), bookingSettings);
              return (
                <div key={d.toISOString()} className="flex-1 text-center pb-2" title={closed ? `Politecnico closed${closed.label ? ` — ${closed.label}` : ''}` : undefined}>
                  <p className={`text-[10px] font-semibold uppercase tracking-wide font-manrope ${isToday ? 'text-[#102C53]' : 'text-gray-400'}`}>{d.toLocaleDateString('en', { weekday: 'short' })}</p>
                  <p className={`text-sm font-bold font-manrope inline-flex items-center justify-center w-7 h-7 rounded-full ${isToday ? 'bg-[#102C53] text-white' : closed ? 'text-red-500' : 'text-gray-700'}`}>{d.getDate()}</p>
                  {closed && <p className="text-[9px] font-semibold text-red-600 font-manrope leading-none">closed</p>}
                </div>
              );
            })}
          </div>

          {/* Grid body */}
          <div className="flex">
            {/* Time axis */}
            <div className={`${isMobile ? 'w-[40px]' : 'w-[52px]'} shrink-0 relative`} style={{ height: gridHeight }}>
              {hourMarks.map(h => (
                <div key={h} className="absolute right-2 text-[10px] font-mono text-gray-400 -translate-y-1/2" style={{ top: (h - rangeStart) * HOUR_PX }}>
                  {h < 24 ? formatTime(h) : ''}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map(d => {
              const ds = localDateStr(d);
              const isToday = ds === todayStr;
              const dayLayout = layoutDayEvents(visibleBookings.filter(b => b.date === ds));
              const ghost = drag && drag.date === ds ? drag : null;
              const closedDay = closureOn(ds, bookingSettings);
              return (
                <div
                  key={ds}
                  data-daycol={ds}
                  onPointerDown={isMobile ? undefined : e => startCreate(e, ds)}
                  onClick={isMobile ? e => tapCreate(e, ds) : undefined}
                  className={`flex-1 relative border-l border-gray-100 ${closedDay && !canManageAllBookings ? 'cursor-not-allowed' : 'cursor-pointer'} ${isToday ? 'bg-[#102C53]/[0.02]' : ''} ${dragActive ? 'select-none' : ''}`}
                  style={{ height: gridHeight }}
                  title={closedDay ? `Politecnico closed${closedDay.label ? ` — ${closedDay.label}` : ''}` : undefined}
                >
                  {closedDay && <div className="absolute inset-0 z-[1] pointer-events-none" style={{ backgroundImage: CLOSED_HATCH }} />}
                  {/* Hour bands + gridlines */}
                  {hourMarks.slice(0, -1).map(h => {
                    const working = isWorkingHour(h, bookingSettings);
                    return (
                      <div key={h} className={`absolute left-0 right-0 border-t border-gray-100 ${working ? '' : 'bg-amber-50/50'}`} style={{ top: (h - rangeStart) * HOUR_PX, height: HOUR_PX }}>
                        <div className="absolute left-0 right-0 border-t border-dashed border-gray-100/70" style={{ top: HOUR_PX / 2 }} />
                      </div>
                    );
                  })}

                  {/* Now indicator */}
                  {isToday && nowHour >= rangeStart && nowHour <= rangeEnd && (
                    <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: (nowHour - rangeStart) * HOUR_PX }}>
                      <div className="relative">
                        <div className="absolute -left-1 -top-1 w-2 h-2 rounded-full bg-red-500" />
                        <div className="border-t border-red-500" />
                      </div>
                    </div>
                  )}

                  {/* Events */}
                  {dayLayout.map(({ ev, lane, lanes }) => {
                    const inst = instruments.find(i => i.id === ev.instrumentId);
                    const isMine = ev.userId === user.id;
                    const status = bookingStatus(ev, todayStr, nowHour);
                    const pending = ev.status === 'pending';
                    // Full drag (move + both edges): managers always; owners only on future
                    // bookings. On mobile everything is tap-to-open (drag fights scrolling).
                    const fullDrag = !isMobile && (canManageBookingsOf(ev.instrumentId) || (isMine && status === 'future'));
                    // In-progress bookings owned by the user: only the END can be dragged.
                    const endOnly = !isMobile && !fullDrag && isMine && status === 'current';
                    const draggingThis = !!drag && drag.kind !== 'create' && drag.booking.id === ev.id;
                    const color = colorOf.get(ev.instrumentId) || '#64748b';
                    const start = Math.max(ev.startHour, rangeStart);
                    const end = Math.min(ev.endHour, rangeEnd);
                    if (end <= start) return null;
                    const top = (start - rangeStart) * HOUR_PX;
                    const height = Math.max((end - start) * HOUR_PX - 2, 15);
                    const widthPct = 100 / lanes;
                    const compact = height < 30;
                    return (
                      <div
                        key={ev.id}
                        onPointerDown={fullDrag ? e => startMove(e, ev) : undefined}
                        onClick={fullDrag ? undefined : e => { e.stopPropagation(); setModal({ mode: 'view', booking: ev }); }}
                        title={`${inst?.name || ev.instrumentId} · ${ev.userName} · ${formatTime(ev.startHour)}–${formatTime(ev.endHour)}${ev.notes ? ' · ' + ev.notes : ''}${pending ? ' · PENDING AUTHORIZATION' : ''}`}
                        className={`absolute rounded-md px-1.5 py-0.5 text-left overflow-hidden text-white shadow-sm hover:shadow-md hover:brightness-105 transition-all z-10 ${isMobile ? '' : 'touch-none'} ${fullDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${draggingThis ? 'opacity-30' : ''}`}
                        style={{
                          top,
                          height,
                          left: `calc(${lane * widthPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                          backgroundColor: color,
                          // Pending (awaiting authorization): hatched
                          backgroundImage: pending ? 'repeating-linear-gradient(135deg, rgba(255,255,255,0.35) 0 4px, transparent 4px 9px)' : undefined,
                          boxShadow: isMine ? `inset 0 0 0 2px rgba(255,255,255,0.9)` : undefined,
                        }}
                      >
                        {fullDrag && <div onPointerDown={e => startResize(e, ev, 'top')} className="absolute -top-0.5 left-0 right-0 h-2 cursor-ns-resize z-20" />}
                        <p className="text-[10px] font-semibold leading-tight truncate pointer-events-none">{pending ? '⏳ ' : ''}{formatTime(ev.startHour)} {inst?.icon} {inst?.name || ev.instrumentId}</p>
                        {!compact && <p className="text-[9px] leading-tight truncate opacity-90 pointer-events-none">{isMine ? 'You' : ev.userName}</p>}
                        {(fullDrag || endOnly) && <div onPointerDown={e => startResize(e, ev, 'bottom')} className="absolute -bottom-0.5 left-0 right-0 h-2 cursor-ns-resize z-20" />}
                      </div>
                    );
                  })}

                  {/* Drag ghost */}
                  {ghost && (
                    <div
                      className="absolute left-0.5 right-0.5 rounded-md border-2 border-dashed border-[#102C53] bg-[#102C53]/10 z-30 pointer-events-none flex items-start justify-center"
                      style={{ top: (ghost.start - rangeStart) * HOUR_PX, height: Math.max((ghost.end - ghost.start) * HOUR_PX, 14) }}
                    >
                      <span className="text-[9px] font-mono text-[#102C53] mt-0.5 font-semibold">{formatTime(ghost.start)}–{formatTime(ghost.end)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Legend */}
      {dropError && (
        <div className="mt-3 bg-red-50 border border-red-100 text-red-700 px-3 py-2 rounded-xl text-xs font-manrope flex items-center gap-2">
          <AlertTriangle size={13} className="shrink-0" /> {dropError}
        </div>
      )}
      <div className="flex items-center gap-3 mt-3 text-[10px] text-gray-500 font-manrope flex-wrap">
        <button type="button" onClick={() => setOnlyMine(v => !v)} aria-pressed={onlyMine} className={`flex items-center gap-1 rounded px-1 -mx-1 hover:bg-gray-100 ${onlyMine ? 'text-[#102C53] font-semibold' : ''}`} title="Your bookings have a white inner border · click to show only yours">
          <span className="w-3 h-3 rounded-sm bg-gray-400 ring-2 ring-inset ring-white" /> Your bookings (white border){onlyMine ? ' · only yours shown' : ''}
        </button>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-gray-400" /> Color = instrument</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-200" /> Outside working hours</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-gray-400" style={{ backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.5) 0 2px, transparent 2px 4px)' }} /> Pending authorization</span>
        <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-red-500" /> Now</span>
        <span className="ml-auto text-gray-400">{isMobile
          ? 'Tap empty space to book · tap a booking for details'
          : 'Drag empty space to book · drag a booking to move (also to another day) · drag its edges to resize'}</span>
      </div>

      {modal && <BookingModal state={modal} onClose={() => setModal(null)} />}
    </div>
  );
}

// Home notices on the user's own absence requests: every request still waiting,
// plus approvals/rejections of the last 30 days until the user dismisses them
// (dismissals are remembered per browser). Approvers also get a one-line
// reminder of how many requests wait for them.
const SEEN_DECISIONS_KEY = 'mimic-lab-seen-absence-decisions';
const decisionKey = (a: Absence) => `${a.id}:${a.status}:${a.decidedAt || ''}`;

function AbsenceNotices({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { user, users, absences, canApproveAbsences } = useLabContext();
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const storageKey = `${SEEN_DECISIONS_KEY}-${user.id}`;
  useEffect(() => {
    try { const raw = localStorage.getItem(storageKey); setSeen(new Set(raw ? (JSON.parse(raw) as string[]) : [])); } catch { /* private mode */ }
  }, [storageKey]);
  const dismiss = (a: Absence) => {
    const next = new Set(seen); next.add(decisionKey(a));
    setSeen(next);
    try { localStorage.setItem(storageKey, JSON.stringify(Array.from(next))); } catch { /* ignore */ }
  };

  const today = todayStr();
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
  const mine = absences
    .filter(a => a.userId === user.id)
    .filter(a => a.status === 'pending'
      ? a.endDate >= today
      : (a.status === 'approved' || a.status === 'rejected') && !!a.decidedAt && a.decidedAt >= cutoff && !seen.has(decisionKey(a)))
    .sort((a, b) => (a.status === 'pending' ? 1 : 0) - (b.status === 'pending' ? 1 : 0) || a.startDate.localeCompare(b.startDate));
  const approverNames = users.filter(u => u.status !== 'alumni' && (u.isAdmin || u.role === 'admin' || u.role === 'pi')).map(u => u.name.split(' ')[0]);
  const waitingForMe = canApproveAbsences ? absences.filter(a => a.status === 'pending').length : 0;
  if (mine.length === 0 && waitingForMe === 0) return null;

  const decidedOn = (iso?: string) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

  return (
    <div className="space-y-3">
      {waitingForMe > 0 && (
        <button onClick={() => onNavigate('absences')} className="w-full bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 text-left flex items-center gap-3 hover:bg-amber-100/70 transition-colors">
          <Hourglass size={16} className="text-amber-700 shrink-0" />
          <span className="flex-1 text-sm text-amber-900 font-manrope"><strong>{waitingForMe}</strong> absence request{waitingForMe !== 1 ? 's' : ''} awaiting your approval</span>
          <span className="text-xs font-semibold text-amber-800 font-manrope">Review →</span>
        </button>
      )}
      {mine.length > 0 && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2">
              <CalendarOff size={16} className="text-[#102C53]" /> Your absence requests
            </h2>
            <button onClick={() => onNavigate('absences')} className="text-xs font-semibold text-[#102C53] font-manrope hover:underline">Open Absences →</button>
          </div>
          <div className="space-y-2">
            {mine.map(a => (
              <div key={a.id} className={`flex flex-wrap items-start gap-2.5 rounded-xl px-3 py-2.5 border ${a.status === 'rejected' ? 'bg-red-50/60 border-red-100' : a.status === 'approved' ? 'bg-green-50/60 border-green-100' : 'bg-amber-50/60 border-amber-100'}`}>
                <span className="w-7 h-7 rounded-lg shrink-0 mt-0.5 flex items-center justify-center text-white" style={{ backgroundColor: absenceTypeMeta[a.type].color }}>
                  {a.status === 'approved' ? <CheckCircle2 size={14} /> : a.status === 'rejected' ? <XCircle size={14} /> : <Hourglass size={14} />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 font-manrope">{absenceRequestLabel[a.type]} <span className="font-normal text-gray-700">— {absenceWhenLabel(a)}</span></p>
                  {a.status === 'pending' && (
                    <p className="text-xs text-amber-800 font-manrope mt-0.5">Not evaluated yet{approverNames.length ? ` — waiting for ${approverNames.join(' or ')}` : ''}.{a.flags ? ` ${a.flags}` : ''}</p>
                  )}
                  {a.status === 'approved' && (
                    <p className="text-xs text-green-800 font-manrope mt-0.5">Approved by {a.decidedBy || 'an approver'}{a.decidedAt ? ` on ${decidedOn(a.decidedAt)}` : ''}.{a.decisionNote ? ` ${a.decisionNote}` : ''}</p>
                  )}
                  {a.status === 'rejected' && (
                    <p className="text-xs text-red-700 font-manrope mt-0.5">Rejected by {a.decidedBy || 'an approver'}{a.decidedAt ? ` on ${decidedOn(a.decidedAt)}` : ''}{a.decisionNote ? `: ${a.decisionNote}` : '.'}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <AbsenceStatusBadge status={a.status} />
                  {a.status !== 'pending' && (
                    <button onClick={() => dismiss(a)} title="Got it — hide this notice" aria-label="Dismiss notice" className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white/80"><X size={14} /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function getInitials(name: string, abbreviation?: string): string {
  if (abbreviation) return abbreviation;
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.substring(0, 3).toUpperCase();
  return parts[0][0].toUpperCase() + parts[parts.length - 1].substring(0, 2).toUpperCase();
}

interface Props {
  onNavigate: (page: string) => void;
}

export default function DashboardPage({ onNavigate }: Props) {
  const { user, permissions, bookings, reagents, cryoVials, wishlist, instruments: mockInstruments, manuals, bookingSettings, approveBooking, removeBooking, canManageAllBookings } = useLabContext();

  // Day (instruments × hours) or Week (days × hours) — remembered per browser.
  const [calView, setCalViewState] = useState<CalendarView>('day');
  useEffect(() => {
    try { const v = localStorage.getItem(CALENDAR_VIEW_KEY); if (v === 'day' || v === 'week') setCalViewState(v); } catch { /* private mode */ }
  }, []);
  const setCalView = (v: CalendarView) => { setCalViewState(v); try { localStorage.setItem(CALENDAR_VIEW_KEY, v); } catch { /* ignore */ } };

  const today = todayStr();
  // Extra-hours bookings waiting for authorization by this user (instrument
  // responsible or booking manager). Own pending requests are listed too.
  const pendingForMe = bookings.filter(b => b.status === 'pending' && b.date >= today && (
    canManageAllBookings || mockInstruments.find(i => i.id === b.instrumentId)?.responsibleUserId === user.id
  )).sort((a, b) => a.date.localeCompare(b.date) || a.startHour - b.startHour);
  const myPending = bookings.filter(b => b.status === 'pending' && b.userId === user.id && b.date >= today);
  const todayBookings = bookings.filter(b => b.date === today);
  const myTodayBookings = todayBookings.filter(b => b.userId === user.id);
  const lowStockReagents = reagents.filter(r => r.currentStock <= r.alertThreshold);
  const pendingOrders = wishlist.filter(w => w.status === 'pending');
  const totalVials = cryoVials.length;

  const badges = [
    { id: 'instruments', label: 'Instruments', sublabel: `${todayBookings.length} booked today`, icon: Calendar, color: 'bg-blue-500', show: true },
    { id: 'reagents', label: 'Reagents', sublabel: `${lowStockReagents.length} low stock`, icon: FlaskConical, color: 'bg-emerald-500', show: true },
    { id: 'cryo', label: 'Cryo Storage', sublabel: `${totalVials} vials stored`, icon: Snowflake, color: 'bg-cyan-500', show: permissions.canManageCryo },
    { id: 'wishlist', label: 'Wishlist', sublabel: `${pendingOrders.length} pending`, icon: ShoppingCart, color: 'bg-amber-500', show: permissions.canRequestOrders },
    { id: 'manuals', label: 'Manuals & SDS', sublabel: 'Protocols & Docs', icon: BookOpen, color: 'bg-purple-500', show: true },
  ];

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Welcome Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#102C53] flex items-center justify-center text-white text-xl font-bold font-manrope shrink-0">
            {getInitials(user.name, user.abbreviation)}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-900 font-manrope">Welcome back, {user.name.split(' ')[0]}!</h1>
            <p className="text-sm text-gray-500 font-manrope mt-0.5">{user.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#102C53]/10 text-[#102C53] text-xs font-semibold font-manrope">
                <Award size={12} />
                {rolePermissions[user.role].label}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-manrope">
                {user.certifications.length} certifications
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-manrope">
                {user.projects.length} projects
              </span>
            </div>
          </div>
        </div>
      </div>

      <AbsenceNotices onNavigate={onNavigate} />

      {/* Action Badges Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {badges.filter(b => b.show).map(badge => {
          const Icon = badge.icon;
          return (
            <button
              key={badge.id}
              onClick={() => onNavigate(badge.id)}
              className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 hover:shadow-md hover:border-gray-200 transition-all text-left group"
            >
              <div className={`w-10 h-10 rounded-xl ${badge.color} flex items-center justify-center mb-3 group-hover:scale-110 transition-transform`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-sm font-semibold text-gray-900 font-manrope">{badge.label}</p>
              <p className="text-xs text-gray-500 font-manrope mt-0.5">{badge.sublabel}</p>
            </button>
          );
        })}
      </div>

      {pendingForMe.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-amber-900 font-manrope flex items-center gap-2 mb-3">
            <Hourglass size={16} /> Bookings awaiting your authorization ({pendingForMe.length})
          </h2>
          <div className="space-y-2">
            {pendingForMe.map(b => {
              const inst = mockInstruments.find(i => i.id === b.instrumentId);
              return (
                <div key={b.id} className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white rounded-xl px-3 py-2 border border-amber-100">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 font-manrope truncate">{inst?.icon} {inst?.name || b.instrumentId} — {b.userName}</p>
                    <p className="text-xs text-gray-500 font-manrope">{formatDate(b.date)} · {formatTime(b.startHour)}–{formatTime(b.endHour)} (extra hours){b.notes ? ` · ${b.notes}` : ''}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => approveBooking(b.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold font-manrope hover:bg-emerald-700 flex items-center gap-1"><CheckCircle2 size={13} /> Authorize</button>
                    <button onClick={() => removeBooking(b.id)} className="px-3 py-1.5 bg-white text-red-600 border border-red-200 rounded-lg text-xs font-semibold font-manrope hover:bg-red-50 flex items-center gap-1"><X size={13} /> Refuse</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {myPending.length > 0 && pendingForMe.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 text-xs text-amber-800 font-manrope flex items-center gap-2">
          <Hourglass size={14} className="shrink-0" />
          <span>{myPending.length === 1 ? 'One of your bookings is' : `${myPending.length} of your bookings are`} waiting for authorization (extra hours). It stays hatched in the calendar until the instrument responsible approves it.</span>
        </div>
      )}

      {/* Weekly Calendar — all bookings, filterable by instrument */}
      {calView === 'day'
        ? <DailyOverview bookings={bookings} instruments={mockInstruments} user={user} bookingSettings={bookingSettings} view={calView} onViewChange={setCalView} />
        : <WeeklyCalendar bookings={bookings} instruments={mockInstruments} user={user} bookingSettings={bookingSettings} view={calView} onViewChange={setCalView} />}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* My Bookings Today */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2 mb-4">
            <Clock size={16} className="text-blue-500" />
            My Bookings Today
          </h2>
          {myTodayBookings.length === 0 ? (
            <p className="text-sm text-gray-400 font-manrope py-4 text-center">No bookings for today</p>
          ) : (
            <div className="space-y-2.5">
              {myTodayBookings.map(booking => {
                const instrument = mockInstruments.find(i => i.id === booking.instrumentId);
                return (
                  <div key={booking.id} className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl">
                    <div className="text-xl">{instrument?.icon || '📋'}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 font-manrope truncate">{instrument?.name || booking.instrumentId}</p>
                      <p className="text-xs text-gray-500 font-manrope">{booking.notes}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-[#102C53] font-manrope">{formatTime(booking.startHour)}</p>
                      <p className="text-xs text-gray-400 font-manrope">{formatTime(booking.endHour)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Alerts */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2 mb-4">
            <AlertTriangle size={16} className="text-amber-500" />
            Alerts
          </h2>
          {lowStockReagents.length === 0 && pendingOrders.length === 0 ? (
            <p className="text-sm text-gray-400 font-manrope py-4 text-center">All clear!</p>
          ) : (
            <div className="space-y-2.5">
              {lowStockReagents.map(r => (
                <div key={r.id} className="flex items-center gap-3 p-3 bg-amber-50 rounded-xl">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center text-amber-600">
                    <AlertTriangle size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 font-manrope truncate">{r.name}</p>
                    <p className="text-xs text-amber-600 font-manrope">Low stock: {r.currentStock}{r.maxStock > 0 ? `/${r.maxStock}` : ''} {r.unit}</p>
                  </div>
                </div>
              ))}
              {pendingOrders.map(w => (
                <div key={w.id} className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600">
                    <ShoppingCart size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 font-manrope truncate">{w.name}</p>
                    <p className="text-xs text-blue-600 font-manrope">Pending approval - {w.requestedByName}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Available Documents (with PDF) */}
      {manuals.filter(m => m.fileUrl).length > 0 && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2 mb-4">
            <FileText size={16} className="text-purple-500" />
            Documents Available
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {manuals.filter(m => m.fileUrl).map(doc => (
              // file_url is a path in the private bucket, not a link: it has to be
              // exchanged for a signed URL, as the Manuals page does.
              <button
                key={doc.id}
                type="button"
                onClick={() => openManualFile(doc.fileUrl!)}
                className="flex items-center gap-3 p-3 bg-purple-50 rounded-xl hover:bg-purple-100 transition-colors group text-left w-full"
              >
                <div className="w-8 h-8 rounded-lg bg-purple-100 group-hover:bg-purple-200 flex items-center justify-center text-purple-600">
                  <Download size={14} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-900 font-manrope truncate">{doc.title}</p>
                  <p className="text-[10px] text-gray-500 font-manrope">{doc.fileName || 'PDF'} &middot; {formatDate(doc.lastUpdated)}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* All Today's Bookings */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
        <h2 className="text-sm font-semibold text-gray-900 font-manrope flex items-center gap-2 mb-4">
          <Calendar size={16} className="text-[#102C53]" />
          All Bookings Today ({todayBookings.length})
        </h2>
        {todayBookings.length === 0 ? (
          <p className="text-sm text-gray-400 font-manrope py-4 text-center">No bookings today</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {todayBookings.sort((a, b) => a.startHour - b.startHour).map(booking => {
              const instrument = mockInstruments.find(i => i.id === booking.instrumentId);
              const isMine = booking.userId === user.id;
              return (
                <div key={booking.id} className={`flex items-center gap-3 p-3 rounded-xl ${isMine ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50'}`}>
                  <div className="text-lg">{instrument?.icon || '📋'}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-gray-900 font-manrope truncate">{instrument?.name}</p>
                    <p className="text-xs text-gray-500 font-manrope">{booking.userName}</p>
                  </div>
                  <span className="text-xs font-mono text-gray-600 shrink-0">
                    {formatTime(booking.startHour)}-{formatTime(booking.endHour)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
