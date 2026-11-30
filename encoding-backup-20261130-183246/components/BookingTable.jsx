import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useMyContext } from "../Context/MyContext";
import { IoClose } from "react-icons/io5";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";

// Folange bookings only. Never read or modify an order or another store's data.
const EMPTY = Object.freeze([]);
const money = value => value == null ? "â€”" : new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(value);
const number = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const keyOf = b => `${b.userId}/${b.bookingId || b.id}`;
const itemsOf = b => Array.isArray(b.items) ? b.items : EMPTY;
const customerOf = b => b.customer?.name || b.userName || b.userEmail || "Customer";
const typeOf = b => b.bookingType === "spa" ? "Spa" : b.bookingType === "service" ? "Beauty Service" : "Unknown";
const statusOf = b => b.bookingStatus || "Unknown";
const dateOf = value => {
  if (!value) return null;
  const d = value?.toDate ? value.toDate() : typeof value.seconds === "number" ? new Date(value.seconds * 1000) : new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
};
const dateLabel = value => dateOf(value)?.toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) || "â€”";
const dateKey = value => {
  const d = dateOf(value);
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
const appointmentOf = b => `${b.appointment?.date || "â€”"} ${b.appointment?.time || ""}`.trim();
const accountOf = b => {
  const p = b.payment || {};
  const n = String(p.paidIntoAccount || p.accountNumber || p.vaNuban || p.vaNUBAN || p.paystack?.accountNumber || "").replace(/\D/g, "");
  return n.length >= 7 ? `${n.slice(0, 3)}****${n.slice(-4)}` : "â€”";
};
// Canonical cumulative service principal is authoritative; do not add the
// deposit and balance inflows again, or infer money received from paidAt.
// Fees and bank transfers are displayed separately from the service balance.
const paymentInfo = b => {
  const total = number(b.totalAmount ?? b.grandTotal);
  const paid = number(b.amountPaid);
  const balance = number(b.outstandingBalance);
  const consistent = total !== null && paid !== null && balance !== null && Math.abs(Math.max(0, total - paid) - balance) < 0.011;
  const state = String(b.payment?.status || "Pending");
  return { total, paid, balance, consistent, payable: number(b.payableTotal), fee: number(b.vat?.amount), state, label: !consistent ? "Review required" : total > 0 && paid >= total && balance === 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid" };
};
const badge = label => label === "Paid" || label === "Completed" || label === "Confirmed" ? "bg-green-100 text-green-800" : label === "Partial" ? "bg-amber-100 text-amber-800" : label === "Cancelled" || label === "Expired" ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-700";
const button = "rounded-lg border border-[#E6D5A9] px-3 py-2 text-sm font-medium text-[#6F5012] hover:bg-[#FFFCF7] disabled:opacity-50";
const primary = "rounded-lg bg-[#8A6517] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6F5012] disabled:opacity-50";
const input = "rounded-lg border border-[#E6D5A9] px-3 py-2 text-sm w-full";

// Print a safe DOM clone, not user-provided HTML. No Firestore reads or writes.
function printNode(node, thermal) {
  if (!node) { toast.error("Nothing to print."); return; }
  const frame = document.createElement("iframe");
  frame.setAttribute("title", "Folange printable booking document");
  Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0", right: "0", bottom: "0" });
  document.body.appendChild(frame);
  const cleanup = () => frame.remove();
  try {
    const d = frame.contentDocument;
    if (!d || !frame.contentWindow) throw new Error("Print frame unavailable");
    d.open(); d.write("<!doctype html><html><head><meta charset='utf-8'><title>Folange Bookings</title></head><body></body></html>"); d.close();
    const style = d.createElement("style");
    style.textContent = `@page { margin: ${thermal ? "3mm" : "10mm"}; ${thermal ? "" : "size: A4 landscape;"} } body { color:#000; font: ${thermal ? "12px monospace" : "10px Arial"}; margin:0; } h2,h3 { text-align:center; margin:6px 0; } p { margin:4px 0; } table { border-collapse:collapse; width:100%; } th,td { border:1px solid #777; padding:4px; text-align:left; overflow-wrap:anywhere; } thead { display:table-header-group; } tr { break-inside:avoid; } .receipt-line { display:flex; justify-content:space-between; gap:8px; margin:5px 0; } .receipt-body { max-width:72mm; margin:auto; } hr { border:0; border-top:1px dashed #333; } .no-print { display:none!important; }`;
    d.head.appendChild(style);
    const clone = node.cloneNode(true);
    clone.querySelectorAll(".no-print, button, input, select, textarea").forEach(x => x.remove());
    [clone, ...clone.querySelectorAll("*")].forEach(x => { x.removeAttribute("style"); });
    d.body.appendChild(d.importNode(clone, true));
    frame.contentWindow.addEventListener("afterprint", cleanup, { once: true });
    frame.contentWindow.focus();
    frame.contentWindow.print();
    // Some mobile browsers do not dispatch afterprint; retain the frame long enough for print preview.
    window.setTimeout(cleanup, 120000);
  } catch (error) { cleanup(); console.error(error); toast.error("Unable to print. Please try again."); }
}

const ReceiptLine = ({ label, value }) => <div className="receipt-line flex justify-between gap-3 py-1"><span>{label}</span><strong className="text-right break-words">{value}</strong></div>;

export default function BookingsTable({ onClose }) {
  const { bookings = EMPTY, bookingsLoading, bookingsLoaded, bookingsError, refreshBookings, refreshAdminBookings, currentUser, isAdmin: contextIsAdmin, loadingUser, closeAllDashboardModals, setShowBookingsModal } = useMyContext();
  const navigate = useNavigate();
  const isAdmin = Boolean(currentUser?.uid && contextIsAdmin && ["admin", "superadmin"].includes(currentUser.role));
  const [selectedKey, setSelectedKey] = useState("");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dateMode, setDateMode] = useState("appointment");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [payment, setPayment] = useState("all");
  const printRef = useRef(null);
  const printAllRef = useRef(null);
  const refresh = isAdmin ? refreshAdminBookings : refreshBookings;
  useEffect(() => { if (!loadingUser && currentUser?.uid && typeof refresh === "function") void refresh(false); }, [refresh, currentUser?.uid, loadingUser]);
  useEffect(() => { setSelectedKey(""); }, [currentUser?.uid, isAdmin]);
  const safeRows = useMemo(() => !currentUser?.uid || loadingUser ? EMPTY : (Array.isArray(bookings) ? bookings : EMPTY).filter(b => {
    const id = b.bookingId || b.id;
    return b.storeId === "folange" && typeof id === "string" && id && !id.includes("/") && typeof b.userId === "string" && b.userId && !b.userId.includes("/") && b.bookingPath === `folange/main/users/${b.userId}/bookings/${id}` && (isAdmin || b.userId === currentUser.uid);
  }), [bookings, currentUser?.uid, loadingUser, isAdmin]);
  const selected = safeRows.find(b => keyOf(b) === selectedKey);
  useEffect(() => {
    if (!selected) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = e => { if (e.key === "Escape") setSelectedKey(""); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", esc); };
  }, [Boolean(selected)]); 
  const filtered = useMemo(() => safeRows.filter(b => {
    const text = [b.bookingId, b.id, customerOf(b), b.customer?.phone, b.customer?.email, b.userEmail, typeOf(b), statusOf(b), appointmentOf(b), ...itemsOf(b).flatMap(i => [i.name, i.category, i.serviceId])].filter(Boolean).join(" ").toLowerCase();
    const day = dateMode === "appointment" ? b.appointment?.date : dateKey(b.createdAt);
    return (!search.trim() || text.includes(search.trim().toLowerCase())) && (!fromDate || (day && day >= fromDate)) && (!toDate || (day && day <= toDate)) && (type === "all" || b.bookingType === type) && (status === "all" || statusOf(b) === status) && (payment === "all" || paymentInfo(b).label === payment);
  }).sort((a,b) => (dateOf(b.createdAt)?.getTime() || 0) - (dateOf(a.createdAt)?.getTime() || 0)), [safeRows, search, fromDate, toDate, dateMode, type, status, payment]);
  const totals = useMemo(() => filtered.reduce((s,b) => {
    const p = paymentInfo(b);
    s.value += p.total ?? 0; s.paid += p.paid ?? 0; s.balance += p.balance ?? 0;
    s.review += p.consistent ? 0 : 1; s.pending += p.label === "Unpaid" ? 1 : 0;
    return s;
  }, { value:0, paid:0, balance:0, review:0, pending:0 }), [filtered]);
  const close = useCallback(() => { setSelectedKey(""); setShowBookingsModal?.(false); closeAllDashboardModals?.(); onClose?.(); }, [setShowBookingsModal, closeAllDashboardModals, onClose]);
  const clear = () => { setSearch(""); setFromDate(""); setToDate(""); setDateMode("appointment"); setType("all"); setStatus("all"); setPayment("all"); };
  const goBalance = b => {
    const p = paymentInfo(b);
    if (b.userId !== currentUser?.uid || !p.consistent || !(p.balance > 0) || !b.balancePayment?.enabled || ["Cancelled", "Expired", "No Show"].includes(statusOf(b))) return;
    // Existing checkout supports the balance REVIEW only until payment routing is deployed.
    close();
    navigate(`/checkout?mode=booking-balance&bookingId=${encodeURIComponent(b.bookingId || b.id)}`, { state: { mode: "booking-balance", bookingId: b.bookingId || b.id } });
  };
  const canReviewBalance = b => b.userId === currentUser?.uid && paymentInfo(b).consistent && paymentInfo(b).balance > 0 && b.balancePayment?.enabled === true && !["Cancelled", "Expired", "No Show"].includes(statusOf(b));
  const statuses = [...new Set(safeRows.map(statusOf))].sort();
  const p = selected ? paymentInfo(selected) : null;
  if (loadingUser) return <p className="p-6">Loading accountâ€¦</p>;
  if (!currentUser?.uid) return <div className="p-6">Please sign in to view bookings. <button className={button} onClick={close}>Close</button></div>;
  return (
    <div className="p-4 sm:p-6 bg-white rounded-2xl shadow-lg w-full max-w-7xl mx-auto mb-24 text-[#3F3528]">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div><p className="text-xs uppercase tracking-widest text-[#8A6517]">Folange Beauty Lounge</p><h2 className="text-2xl font-bold">{isAdmin ? "All Bookings / Appointments" : "My Bookings"}</h2></div>
        <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={bookingsLoading || !refresh} onClick={() => refresh?.(true)}>Refresh bookings</button><button type="button" className={primary} disabled={!filtered.length || bookingsLoading || !!bookingsError} onClick={() => printNode(printAllRef.current, false)}>Print Bookings</button><button type="button" aria-label="Close bookings" className={button} onClick={close}><IoClose size={20}/></button></div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <label className="text-sm">Search name / booking / treatment<input className={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Customer, phone, service, IDâ€¦"/></label>
        <label className="text-sm">Date filter<select className={input} value={dateMode} onChange={e => setDateMode(e.target.value)}><option value="appointment">Appointment date</option><option value="created">Booking creation date</option></select></label>
        <label className="text-sm">From<input type="date" className={input} value={fromDate} onChange={e => setFromDate(e.target.value)}/></label>
        <label className="text-sm">To<input type="date" className={input} value={toDate} onChange={e => setToDate(e.target.value)}/></label>
        <label className="text-sm">Booking type<select className={input} value={type} onChange={e => setType(e.target.value)}><option value="all">All types</option><option value="spa">Spa treatments</option><option value="service">Beauty services</option></select></label>
        <label className="text-sm">Booking status<select className={input} value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="text-sm">Payment<select className={input} value={payment} onChange={e => setPayment(e.target.value)}><option value="all">All payments</option>{["Paid","Partial","Unpaid","Review required"].map(s => <option key={s}>{s}</option>)}</select></label>
        <button type="button" className={`${button} self-end`} onClick={clear}>Clear filters</button>
      </div>
      {fromDate && toDate && fromDate > toDate && <p role="alert" className="text-red-700 mb-3">From date must not be after To date.</p>}
      {bookingsLoading && <p role="status" className="mb-3">Loading bookingsâ€¦</p>}
      {bookingsError && <p role="alert" className="bg-red-50 text-red-800 p-3 rounded mb-3">Unable to refresh bookings: {bookingsError}. Displayed records may be stale.</p>}
      {!refresh && <p role="alert">Booking retrieval is not connected to MyContext.</p>}
      <div ref={printAllRef}>
        <h3 className="font-semibold mb-3">Booking report Â· {filtered.length} records</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          {[["Bookings", filtered.length], ["Service value", money(totals.value)], ["Service amount paid", money(totals.paid)], ["Service balance", money(totals.balance)]].map(([label,value]) => <div key={label} className="border border-[#E6D5A9] bg-[#FFFCF7] rounded-xl p-3"><p className="text-xs">{label}</p><strong className="text-lg">{value}</strong></div>)}
        </div>
        <p className="text-xs mb-3">Unpaid: {totals.pending} Â· Records requiring financial review: {totals.review}. Totals include filtered pending and cancelled records; they are not recognised revenue. Missing amounts are excluded.</p>
        <div className="overflow-x-auto border border-[#E6D5A9] rounded-xl">
          <table className="min-w-[1550px] w-full text-sm text-left">
            <thead className="bg-[#8A6517] text-white"><tr>{["SN","Booking ID","Customer","Treatment / Service","Type","Appointment (WAT)","Duration","Service cost","Initial payable","Service paid","Service balance","Payment","Paid into (VA)","Booking status","Created"].map(h => <th key={h} className="p-3">{h}</th>)}<th className="p-3 no-print">Action</th></tr></thead>
            <tbody>{filtered.map((b,index) => { const pi = paymentInfo(b); return <tr key={keyOf(b)} className={`border-b ${pi.label === "Unpaid" ? "bg-gray-50 text-gray-600" : "hover:bg-[#FFFCF7]"}`}>
              <td className="p-3">{index+1}</td><td className="p-3 break-all">{b.bookingId || b.id}</td><td className="p-3">{customerOf(b)}<div className="text-xs">{b.customer?.phone}</div></td><td className="p-3">{itemsOf(b).map(i => i.name || "Service").join(", ") || "â€”"}</td><td className="p-3">{typeOf(b)}</td><td className="p-3 whitespace-nowrap">{appointmentOf(b)}</td><td className="p-3">{b.appointment?.duration ?? "â€”"} min</td><td className="p-3">{money(pi.total)}</td><td className="p-3">{money(pi.payable)}</td><td className="p-3 font-semibold">{money(pi.paid)}</td><td className="p-3 font-semibold">{money(pi.balance)}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${badge(pi.label)}`}>{pi.label}</span><div className="text-xs mt-1">{b.payment?.provider || "Not selected"}</div></td><td className="p-3">{accountOf(b)}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${badge(statusOf(b))}`}>{statusOf(b)}</span></td><td className="p-3">{dateLabel(b.createdAt)}</td><td className="p-3 no-print"><button type="button" className={button} onClick={() => setSelectedKey(keyOf(b))}>View details</button></td>
            </tr>; })}</tbody>
          </table>
          {!filtered.length && !bookingsLoading && !bookingsError && <p className="text-center p-8">{bookingsLoaded ? "No matching bookings found." : "Bookings have not been loaded yet."}</p>}
        </div>
      </div>
      {selected && p && <div role="dialog" aria-modal="true" aria-label="Booking details" className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-3" onClick={() => setSelectedKey("")}>
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5" onClick={e => e.stopPropagation()}>
          <div className="flex justify-between items-center mb-4"><h3 className="font-bold text-lg">Booking details</h3><button type="button" aria-label="Close receipt" onClick={() => setSelectedKey("")}><IoClose size={24}/></button></div>
          <div ref={printRef} className="receipt-body border border-[#E6D5A9] rounded-xl p-4 text-sm">
            <h2 className="text-center font-serif text-xl">FOLANGE</h2><p className="text-center font-semibold">Beauty Lounge</p><p className="text-center">{p.consistent && p.paid > 0 ? "Booking payment statement" : "Booking summary â€” not a payment receipt"}</p><hr className="my-3"/>
            <ReceiptLine label="Booking ID" value={selected.bookingId || selected.id}/><ReceiptLine label="Customer" value={customerOf(selected)}/><ReceiptLine label="Phone" value={selected.customer?.phone || "â€”"}/><ReceiptLine label="Email" value={selected.customer?.email || selected.userEmail || "â€”"}/><ReceiptLine label="Created" value={dateLabel(selected.createdAt)}/><ReceiptLine label="Type" value={typeOf(selected)}/><ReceiptLine label="Appointment (WAT)" value={appointmentOf(selected)}/><ReceiptLine label="Duration" value={`${selected.appointment?.duration ?? "â€”"} minutes`}/><ReceiptLine label="Appointment status" value={selected.appointment?.status || "Requested"}/><ReceiptLine label="Booking status" value={statusOf(selected)}/><hr className="my-3"/>
            {itemsOf(selected).map((i,index) => <div key={`${i.serviceId || "item"}-${index}`}><ReceiptLine label={`${i.name || "Service"} Ã— ${i.quantity ?? 1}`} value={money(number(i.price))}/><p className="text-xs">{i.category} Â· {i.duration ?? "â€”"} min</p></div>)}<hr className="my-3"/>
            <ReceiptLine label="Service cost" value={money(p.total)}/><ReceiptLine label="Payment preference" value={selected.paymentOption === "deposit" ? `Deposit (${selected.depositPercentage}%)` : "Full payment"}/><ReceiptLine label="Initial payment principal" value={money(number(selected.payableBase))}/><ReceiptLine label="Initial payment charge" value={money(p.fee)}/><ReceiptLine label="Initial payable" value={money(p.payable)}/><ReceiptLine label="Service amount paid" value={money(p.paid)}/><ReceiptLine label="Outstanding service balance" value={money(p.balance)}/><ReceiptLine label="Payment status" value={p.label}/><ReceiptLine label="Provider" value={selected.payment?.provider || "â€”"}/><ReceiptLine label="Payment reference" value={selected.payment?.reference || "â€”"}/><ReceiptLine label="Paid into (masked)" value={accountOf(selected)}/><ReceiptLine label="Recorded payment date" value={dateLabel(selected.payment?.paidAt)}/>
            {!p.consistent && <p className="text-red-700">Financial amounts require verification; this statement is not proof of payment.</p>}
            <hr className="my-3"/><p className="text-center">Thank you for choosing Folange Beauty Lounge.</p><p className="text-center text-xs">A requested appointment is not a confirmed reservation.</p>
          </div>
          <div className="flex flex-wrap gap-2 mt-4"><button type="button" className={primary} disabled={bookingsLoading || !!bookingsError} onClick={() => printNode(printRef.current,true)}>Print {p.consistent && p.paid > 0 ? "Payment Statement" : "Booking Summary"}</button><button type="button" className={button} disabled={bookingsLoading || !refresh} onClick={() => refresh?.(true)}>Refresh payment status</button>{canReviewBalance(selected) && <button type="button" className={button} disabled={bookingsLoading || !!bookingsError} onClick={() => goBalance(selected)}>Review outstanding balance</button>}</div>
          <p className="text-xs text-gray-600 mt-3">Payment confirmation and appointment status changes require the verified backend. No manual payment overrides are available here.</p>
        </div>
      </div>}
    </div>
  );
}

