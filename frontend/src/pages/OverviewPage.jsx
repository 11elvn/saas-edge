// ============================================================
// 📁 pages/OrdersManagement.jsx — Orders (Design 1: stat cards + filter pills)
// Status pills + stat cards (with sparklines + period comparison) + search
// + filter chips (Status / Date / Wilaya / Product / Assignee / Confirmed by / Delivery type / Duplicates / Created via)
// + Export + team assignment + table
// + Create Order (manual order from the merchant dashboard)
// ============================================================
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { usePrefs } from "../context/PrefsContext";
import { ALGERIAN_CITIES, getCityLabel } from "../constants/algerianCities";

const API      = () => import.meta.env.VITE_API_URL;
const getToken = () => localStorage.getItem("token");

const ALGERIAN_PHONE_REGEX = /^0[5-7][0-9]{8}$/;

const STATUS_CONFIG = {
  pending:   { label: "Pending", color: "#f59e0b", bg: "#fffbeb", border: "#fde68a" },
  shipped:   { label: "Shipped",     color: "#3b82f6", bg: "#eff6ff", border: "#bfdbfe" },
  delivered: { label: "Delivered",   color: "#10b981", bg: "#f0fdf4", border: "#bbf7d0" },
  cancelled: { label: "Cancelled",       color: "#ef4444", bg: "#fef2f2", border: "#fecaca" },
};

const DELIVERY_TYPES = { home: "Home delivery", stopdesk: "Stopdesk" };
const CREATED_VIA    = { store: "Store", dashboard: "Dashboard" };
const NONE           = "__none__"; // قيمة فلتر = بلا مسؤول / غير مؤكد

const FILTERS = [
  { key: "all",       label: "All"       },
  { key: "pending",   label: "Pending"   },
  { key: "shipped",   label: "Shipped"   },
  { key: "delivered", label: "Delivered" },
  { key: "cancelled", label: "Cancelled" },
];

// ── Date periods (same options as Overview + "All time") ──────
const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d; };
const addDays    = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const PERIODS = [
  { key: "all", label: "All time", range: null },
  {
    key: "today", label: "Today",
    range: (now) => { const s = startOfDay(now); return { from: s.getTime(), to: addDays(s, 1).getTime() }; },
  },
  {
    key: "yesterday", label: "Yesterday",
    range: (now) => { const s = startOfDay(now); return { from: addDays(s, -1).getTime(), to: s.getTime() }; },
  },
  {
    key: "7d", label: "Last 7 days",
    range: (now) => { const s = startOfDay(now); return { from: addDays(s, -6).getTime(), to: addDays(s, 1).getTime() }; },
  },
  {
    key: "30d", label: "Last 30 days",
    range: (now) => { const s = startOfDay(now); return { from: addDays(s, -29).getTime(), to: addDays(s, 1).getTime() }; },
  },
  {
    key: "month", label: "This month",
    range: (now) => {
      const s = startOfDay(now);
      return { from: new Date(s.getFullYear(), s.getMonth(), 1).getTime(), to: addDays(s, 1).getTime() };
    },
  },
  {
    key: "lastMonth", label: "Last month",
    range: (now) => {
      const s = startOfDay(now);
      return {
        from: new Date(s.getFullYear(), s.getMonth() - 1, 1).getTime(),
        to:   new Date(s.getFullYear(), s.getMonth(), 1).getTime(),
      };
    },
  },
];

// ── CSS ────────────────────────────────────────────────────────
const CSS = `
.od-page{
  display:flex;flex-direction:column;gap:16px;
  position:relative;border-radius:22px;padding:24px;
  border:1px solid rgba(255,255,255,.9);
  background:
    radial-gradient(520px 340px at 92% -6%, rgba(167,139,250,.55), transparent 70%),
    radial-gradient(420px 300px at 6% 2%, rgba(251,207,232,.45), transparent 70%),
    radial-gradient(380px 280px at 100% 72%, rgba(186,230,253,.45), transparent 70%),
    radial-gradient(460px 360px at -4% 105%, rgba(196,181,253,.5), transparent 70%),
    radial-gradient(380px 260px at 55% 48%, rgba(221,214,254,.45), transparent 70%),
    #faf7ff;
  box-shadow:0 10px 40px rgba(137,75,244,.10), inset 0 1px 0 rgba(255,255,255,.9);
  font-family:'Inter',sans-serif;color:#111827;
}

/* header */
.od-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}
.od-title{font-size:1.5rem;font-weight:700;color:#111827;line-height:1.2;margin:0;}
.od-sub{font-size:.82rem;color:#6b7280;margin:4px 0 0;}
.od-circ{
  width:42px;height:42px;border-radius:50%;
  border:1px solid rgba(255,255,255,.9);background:#fff;color:#6b7280;
  box-shadow:0 2px 10px rgba(137,75,244,.10);
  display:flex;align-items:center;justify-content:center;cursor:pointer;
  transition:color .15s,box-shadow .15s;
}
.od-circ:hover{color:#894bf4;box-shadow:0 4px 16px rgba(137,75,244,.18);}
.od-hact{display:flex;gap:8px;align-items:center;}
.od-circ:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}

/* create order button (same look as "Edit theme") */
.od-btn-create{
  display:inline-flex;align-items:center;gap:8px;
  height:42px;padding:0 20px;border-radius:999px;border:none;
  background:#894bf4;color:#fff;
  font-size:.85rem;font-weight:600;
  cursor:pointer;font-family:inherit;transition:background .15s,box-shadow .15s;
  box-shadow:0 4px 14px rgba(137,75,244,.25);
}
.od-btn-create:hover{background:#7c3aed;box-shadow:0 6px 18px rgba(137,75,244,.32);}
.od-btn-create:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-btn-create:disabled{opacity:.6;cursor:not-allowed;}

/* stat cards row: date card + 4 metric cards */
.od-stats{
  display:grid;grid-template-columns:minmax(150px,.85fr) repeat(4,minmax(0,1fr));gap:12px;
  position:relative;z-index:5;
}
.od-sc{
  display:flex;flex-direction:column;min-width:0;
  padding:18px 20px 14px;border-radius:22px;background:#fff;
  border:1px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(137,75,244,.08);
}
.od-sc__top{display:flex;align-items:center;gap:8px;}
.od-sc__ic{width:28px;height:28px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.od-sc__ic svg{width:15px;height:15px;}
.od-sc__l{font-size:.85rem;font-weight:500;color:#6b7280;margin:0;}
.od-sc__v{font-size:1.9rem;font-weight:700;line-height:1.15;color:#111827;margin:6px 0 2px;}
.od-sc__d{font-size:.8rem;font-weight:600;margin:0 0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.od-sc__d--good{color:#10b981;}
.od-sc__d--bad{color:#ef4444;}
.od-sc__d--flat{color:#9ca3af;}
.od-sc__vs{font-weight:500;color:#9ca3af;}
.od-sc__spark{display:block;width:100%;height:30px;margin-top:auto;}

/* date select (card) */
.od-dsel{position:relative;height:100%;}
.od-dsel__btn{
  display:flex;align-items:center;justify-content:center;gap:9px;width:100%;height:100%;min-height:64px;padding:0 18px;
  border:1px solid rgba(255,255,255,.9);border-radius:22px;background:#fff;
  box-shadow:0 2px 10px rgba(137,75,244,.08);
  font-family:inherit;font-size:.95rem;font-weight:600;color:#111827;cursor:pointer;
  transition:box-shadow .15s;
}
.od-dsel__btn:hover{box-shadow:0 4px 16px rgba(137,75,244,.18);}
.od-dsel__btn:hover svg{color:#894bf4;}
.od-dsel__btn:focus-visible{outline:2px solid #894bf4;outline-offset:1px;}
.od-dsel__btn svg{flex-shrink:0;color:#6b7280;}
.od-dsel__chev{transition:transform .15s;}
.od-dsel.is-open .od-dsel__chev{transform:rotate(180deg);}
.od-dsel__menu{
  position:absolute;top:calc(100% + 8px);left:0;min-width:190px;
  background:#fff;border:1px solid #ebe7f7;border-radius:24px;
  box-shadow:0 12px 36px rgba(137,75,244,.14);padding:8px;z-index:30;
  animation:od-pop .14s ease;
}
.od-dsel__item{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  width:100%;padding:10px 16px;border:none;border-radius:999px;background:none;
  font-family:inherit;font-size:.85rem;font-weight:500;color:#374151;
  cursor:pointer;text-align:start;transition:background .15s,color .15s;
}
.od-dsel__item:hover{background:#f4f1fe;color:#894bf4;}
.od-dsel__item--on,.od-dsel__item--on:hover{background:#894bf4;color:#fff;}
@keyframes od-pop{from{opacity:0;transform:translateY(-4px);}to{opacity:1;transform:translateY(0);}}

/* filter chips */
.od-chips{display:flex;gap:8px;flex-wrap:wrap;}
.od-chip{
  display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 8px 0 16px;
  border:1px solid rgba(255,255,255,.9);border-radius:999px;background:#fff;
  box-shadow:0 2px 10px rgba(137,75,244,.10);
  font-family:inherit;font-size:.85rem;font-weight:600;color:#374151;cursor:pointer;
  transition:box-shadow .15s,color .15s;
}
.od-chip:hover{color:#894bf4;box-shadow:0 4px 16px rgba(137,75,244,.18);}
.od-chip:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-chip__dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex-shrink:0;}
.od-chip__n{
  min-width:24px;height:24px;padding:0 7px;border-radius:999px;
  display:inline-flex;align-items:center;justify-content:center;
  background:#f4f1fe;color:#894bf4;font-size:.75rem;font-weight:700;
}
.od-chip.is-on,.od-chip.is-on:hover{background:#894bf4;color:#fff;box-shadow:0 4px 14px rgba(137,75,244,.28);}
.od-chip.is-on .od-chip__n{background:rgba(255,255,255,.25);color:#fff;}

/* search */
.od-search{
  display:flex;align-items:center;gap:10px;height:44px;padding:0 18px;
  border:1px solid rgba(255,255,255,.9);border-radius:999px;background:#fff;
  box-shadow:0 2px 10px rgba(137,75,244,.10);color:#9ca3af;
}
.od-search:focus-within{box-shadow:0 0 0 2px #894bf4;}
.od-search input{
  flex:1;min-width:0;border:none;outline:none;background:transparent;
  font-family:inherit;font-size:.85rem;color:#111827;
}
.od-search input::placeholder{color:#9ca3af;}

/* attribute filter chips */
.od-frow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;position:relative;z-index:4;}
.od-fc{
  display:inline-flex;align-items:center;height:40px;border-radius:999px;
  border:1px solid #e6e0f5;background:#fff;color:#374151;
  transition:border-color .15s,background .15s,color .15s,box-shadow .15s;
}
.od-fc:hover{border-color:#c4b5fd;color:#894bf4;}
.od-fc.is-open{border-color:#894bf4;box-shadow:0 0 0 2px rgba(137,75,244,.18);}
.od-fc.is-on{border-color:#894bf4;background:#f4f1fe;color:#7c3aed;}
.od-fc__main{
  display:inline-flex;align-items:center;gap:8px;height:100%;padding:0 16px;
  border:none;background:none;color:inherit;border-radius:999px;
  font-family:inherit;font-size:.85rem;font-weight:600;cursor:pointer;white-space:nowrap;
}
.od-fc.is-on .od-fc__main{padding-right:6px;}
.od-fc__main:focus-visible,.od-fc__x:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-fc__t{max-width:220px;overflow:hidden;text-overflow:ellipsis;}
.od-fc__x{
  width:24px;height:24px;margin-right:8px;border:none;border-radius:50%;background:transparent;color:inherit;
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
}
.od-fc__x:hover{background:rgba(137,75,244,.14);}
.od-export{margin-left:auto;gap:8px;padding:0 16px;font-family:inherit;font-size:.85rem;font-weight:600;cursor:pointer;}
.od-export:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-clearall{
  border:none;background:none;padding:0 6px;height:40px;
  font-family:inherit;font-size:.85rem;font-weight:600;color:#894bf4;cursor:pointer;
}
.od-clearall:hover{text-decoration:underline;}
.od-clearall:focus-visible{outline:2px solid #894bf4;outline-offset:2px;border-radius:6px;}

/* filter popover */
.od-fpop{
  position:fixed;z-index:300;width:264px;background:#fff;border:1px solid #ebe7f7;border-radius:22px;
  box-shadow:0 12px 36px rgba(137,75,244,.16);padding:10px;
  font-family:'Inter',sans-serif;animation:od-pop .14s ease;
}
.od-fpop__search{
  display:flex;align-items:center;gap:8px;height:38px;padding:0 12px;margin-bottom:8px;
  border:1px solid #ebe7f7;border-radius:999px;color:#9ca3af;
}
.od-fpop__search:focus-within{border-color:#894bf4;box-shadow:0 0 0 2px rgba(137,75,244,.18);}
.od-fpop__search input{
  flex:1;min-width:0;border:none;outline:none;background:transparent;
  font-family:inherit;font-size:.82rem;color:#111827;
}
.od-fpop__list{max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.od-fpop__item{
  display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:999px;
  font-size:.83rem;font-weight:500;color:#374151;cursor:pointer;
}
.od-fpop__item:hover{background:#f4f1fe;color:#894bf4;}
.od-fpop__lbl{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-fpop__n{
  min-width:22px;height:22px;padding:0 7px;border-radius:999px;background:#f4f1fe;color:#894bf4;
  font-size:.72rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;
}
.od-fpop__empty{padding:14px 10px;text-align:center;color:#9ca3af;font-size:.8rem;}
.od-fpop__foot{display:flex;justify-content:flex-end;margin-top:8px;padding-top:8px;border-top:1px solid #f1ecfd;}
.od-fpop__clear{
  height:32px;padding:0 14px;border:none;border-radius:999px;background:none;
  font-family:inherit;font-size:.8rem;font-weight:600;color:#894bf4;cursor:pointer;
}
.od-fpop__clear:hover:not(:disabled){background:#f4f1fe;}
.od-fpop__clear:disabled{color:#c9c4d9;cursor:not-allowed;}

/* table card */
.od-card{
  background:#fff;border:1px solid rgba(255,255,255,.85);border-radius:22px;
  box-shadow:0 4px 20px rgba(137,75,244,.07);overflow:hidden;
}
.od-scroll{overflow-x:auto;}
.od-grid{min-width:1220px;}
.od-row{
  position:relative;
  display:grid;grid-template-columns:34px 1.05fr 1.15fr 1.35fr 1.35fr 1.25fr 1.1fr 1.1fr .9fr;
  gap:12px;align-items:center;padding:12px 18px;font-size:.84rem;
}
.od-row + .od-row{border-top:1px solid #f1ecfd;}
.od-row--head{font-size:.78rem;color:#6b7280;font-weight:600;padding:14px 18px;background:#fff;border-bottom:1px solid #f1ecfd;}
.od-row:not(.od-row--head):hover{background:rgba(244,241,254,.55);}
.od-row.is-sel{background:rgba(237,233,255,.6);}
.od-th-r{text-align:right;}
.od-cb{width:18px;height:18px;accent-color:#894bf4;cursor:pointer;margin:0;}
.od-num{
  display:block;border:none;background:none;padding:0;margin:0;text-align:left;
  font-family:inherit;font-size:.86rem;font-weight:600;color:#111827;cursor:pointer;
}
.od-num:hover{color:#894bf4;}
.od-num:focus-visible{outline:2px solid #894bf4;outline-offset:2px;border-radius:4px;}
.od-date{color:#9ca3af;font-size:.76rem;margin:3px 0 0;}
.od-prod{display:flex;align-items:center;gap:10px;min-width:0;}
.od-thumb{
  width:38px;height:38px;border-radius:50%;flex-shrink:0;
  background:#ede9ff center/cover no-repeat;color:#894bf4;
  display:flex;align-items:center;justify-content:center;
}
.od-pname{font-weight:600;color:#111827;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-psub{font-size:.76rem;color:#9ca3af;margin:2px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-more{color:#894bf4;font-weight:700;}
.od-dv{font-weight:600;color:#111827;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-dvs{font-size:.76rem;color:#9ca3af;margin:2px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-st{
  display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 8px 0 12px;
  border:1px solid;border-radius:999px;font-family:inherit;font-size:.76rem;font-weight:700;
  cursor:pointer;white-space:nowrap;
}
.od-st--static{padding:0 12px;cursor:default;}
.od-st:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-st i{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;}
.od-st svg{opacity:.6;}
.od-age{display:flex;align-items:center;gap:6px;margin-top:5px;font-size:.76rem;color:#6b7280;}
.od-age i{width:6px;height:6px;border-radius:50%;display:inline-block;}
.od-smenu{
  position:fixed;z-index:300;min-width:170px;background:#fff;border:1px solid #ebe7f7;
  border-radius:20px;box-shadow:0 12px 36px rgba(137,75,244,.16);padding:6px;
  font-family:'Inter',sans-serif;animation:od-pop .14s ease;
}
.od-smenu button{
  display:flex;align-items:center;gap:8px;width:100%;padding:9px 14px;border:none;border-radius:999px;
  background:none;font-family:inherit;font-size:.82rem;font-weight:500;color:#374151;cursor:pointer;text-align:left;
}
.od-smenu button:hover{background:#f4f1fe;color:#894bf4;}
.od-smenu button i{width:7px;height:7px;border-radius:50%;display:inline-block;}
.od-asg{
  width:34px;height:34px;border-radius:50%;border:1px dashed #c4b5fd;background:#fff;color:#9ca3af;
  display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;
  transition:color .15s,border-color .15s,background .15s;
}
.od-asg:hover{color:#894bf4;border-color:#894bf4;background:#f4f1fe;}
.od-asg:focus-visible,.od-asg-btn:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-asg-btn{
  display:inline-flex;align-items:center;gap:8px;max-width:100%;min-width:0;
  border:none;background:none;padding:0;font-family:inherit;font-size:.84rem;font-weight:600;color:#111827;cursor:pointer;
}
.od-asg-btn:hover{color:#894bf4;}
.od-cby{display:inline-flex;align-items:center;gap:8px;max-width:100%;min-width:0;font-size:.84rem;font-weight:600;color:#111827;}
.od-asg-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-dash{color:#c9c4d9;}
.od-bd{
  display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:999px;
  font-size:.72rem;font-weight:600;white-space:nowrap;width:fit-content;
}
.od-bd svg{width:12px;height:12px;}
.od-bd--teal{background:#E1F5EE;color:#085041;}
.od-bd--amber{background:#FAEEDA;color:#633806;}
.od-bd--blue{background:#E6F1FB;color:#0C447C;}
.od-bd--purple{background:#EEEDFE;color:#3C3489;}
.od-dv + .od-bd{margin-top:5px;}
.od-av-sm{
  width:28px;height:28px;border-radius:50%;flex-shrink:0;background:#ede9ff;color:#894bf4;
  font-size:.7rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;
}
.od-amenu{min-width:220px;max-width:260px;}
.od-amenu__row{display:flex;align-items:center;gap:2px;}
.od-amenu__row > button:first-child{flex:1;min-width:0;}
.od-amenu .is-on{background:#f4f1fe;color:#894bf4;}
.od-amenu .od-amenu__x{width:28px;height:28px;padding:0;justify-content:center;flex-shrink:0;color:#9ca3af;}
.od-amenu .od-amenu__x:hover{background:#fef2f2;color:#ef4444;}
.od-amenu__empty{margin:0;padding:8px 14px;font-size:.78rem;color:#9ca3af;}
.od-amenu__add{display:flex;align-items:center;gap:6px;margin-top:6px;padding-top:8px;border-top:1px solid #f1ecfd;}
.od-amenu__add input{
  flex:1;min-width:0;height:34px;padding:0 12px;border:1px solid #ebe7f7;border-radius:999px;outline:none;
  font-family:inherit;font-size:.8rem;color:#111827;
}
.od-amenu__add input:focus{border-color:#894bf4;box-shadow:0 0 0 2px rgba(137,75,244,.18);}
.od-amenu .od-amenu__go{width:34px;height:34px;padding:0;justify-content:center;flex-shrink:0;background:#894bf4;color:#fff;}
.od-amenu .od-amenu__go:hover{background:#7c3aed;color:#fff;}
.od-total{text-align:right;font-weight:700;color:#111827;white-space:nowrap;}
.od-hov{
  position:absolute;right:10px;top:50%;transform:translateY(-50%);
  display:flex;gap:6px;padding:8px;background:#fff;border:1px solid #ebe7f7;border-radius:14px;
  box-shadow:0 6px 20px rgba(137,75,244,.15);
  opacity:0;pointer-events:none;transition:opacity .15s;z-index:2;
}
.od-row:hover .od-hov,.od-row:focus-within .od-hov{opacity:1;pointer-events:auto;}
.od-ib--ok{color:#10b981;}
.od-ib--ok:hover{background:#f0fdf4;border-color:#bbf7d0;}

.od-cust{display:flex;align-items:center;gap:10px;min-width:0;}
.od-av{
  width:36px;height:36px;border-radius:50%;flex-shrink:0;
  background:#ede9ff;color:#894bf4;font-weight:700;font-size:.9rem;
  display:flex;align-items:center;justify-content:center;
}
.od-name{font-weight:600;color:#111827;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-phone{font-size:.74rem;color:#9ca3af;margin:2px 0 0;direction:ltr;text-align:left;}
.od-items{display:flex;flex-direction:column;gap:3px;min-width:0;}
.od-item{color:#374151;font-size:.8rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.od-item small{color:#9ca3af;font-size:.74rem;}
.od-var{color:#894bf4;font-size:.72rem;font-weight:600;}
.od-city{color:#894bf4;font-weight:600;}
.od-addr{color:#9ca3af;font-size:.72rem;margin:2px 0 0;}
.od-price{font-weight:700;color:#10b981;white-space:nowrap;}

.od-badge{
  display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;
  border-radius:999px;border:1px solid;font-size:.72rem;font-weight:700;white-space:nowrap;
  width:fit-content;
}
.od-badge i{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;}

.od-acts{display:flex;gap:6px;align-items:center;}
.od-ib{
  width:34px;height:34px;border-radius:50%;
  display:flex;align-items:center;justify-content:center;cursor:pointer;
  background:#fff;border:1px solid #ebe7f7;color:#6b7280;
  transition:background .15s,color .15s,border-color .15s;
}
.od-ib:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-ib--go{background:#894bf4;border-color:#894bf4;color:#fff;}
.od-ib--go:hover{background:#7c3aed;border-color:#7c3aed;}
.od-ib--no{color:#ef4444;}
.od-ib--no:hover{background:#fef2f2;border-color:#fecaca;}
.od-ib--view:hover{background:#f4f1fe;border-color:#e0d2fa;color:#894bf4;}

/* modals */
.od-ov{
  position:fixed;inset:0;z-index:200;padding:16px;
  background:rgba(17,24,39,.35);
  display:flex;align-items:center;justify-content:center;
}
.od-modal{
  width:min(460px,100%);max-height:90vh;overflow-y:auto;
  background:#fff;border-radius:24px;padding:22px;
  box-shadow:0 20px 60px rgba(137,75,244,.22);
}
.od-modal--wide{width:min(560px,100%);}
.od-modal__head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;}
.od-modal__title{font-size:1.1rem;font-weight:700;margin:0;color:#111827;}
.od-dl{display:flex;flex-direction:column;}
.od-dl__row{display:flex;justify-content:space-between;gap:16px;padding:11px 0;font-size:.85rem;}
.od-dl__row + .od-dl__row{border-top:1px solid #f1ecfd;}
.od-dl__k{color:#9ca3af;flex-shrink:0;}
.od-dl__v{color:#111827;font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere;}
.od-dl__v--ltr{direction:ltr;}

/* create order form */
.od-form{display:flex;flex-direction:column;gap:14px;}
.od-f2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.od-fld{display:flex;flex-direction:column;gap:6px;min-width:0;}
.od-lbl{font-size:.75rem;font-weight:600;color:#6b7280;}
.od-inp{
  height:42px;padding:0 14px;border:1px solid #ebe7f7;border-radius:999px;background:#fff;
  font-family:inherit;font-size:.85rem;color:#111827;outline:none;min-width:0;width:100%;box-sizing:border-box;
  transition:box-shadow .15s,border-color .15s;
}
.od-inp:focus{border-color:#894bf4;box-shadow:0 0 0 2px rgba(137,75,244,.25);}
.od-inp--area{height:auto;min-height:70px;padding:10px 14px;border-radius:18px;resize:vertical;}
.od-line{
  display:grid;grid-template-columns:1fr 70px 34px;gap:8px;align-items:center;
}
.od-line__opts{grid-column:1 / -1;display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.od-line + .od-line{padding-top:10px;border-top:1px solid #f1ecfd;}
.od-add{
  align-self:flex-start;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;
  border:1px dashed #c4b5fd;border-radius:999px;background:#fff;color:#894bf4;
  font-family:inherit;font-size:.8rem;font-weight:600;cursor:pointer;
}
.od-add:hover{background:#f4f1fe;}
.od-sum{
  display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:16px;
  background:#f4f1fe;font-size:.82rem;color:#374151;
}
.od-sum__row{display:flex;justify-content:space-between;gap:12px;}
.od-sum__row--tot{font-weight:700;color:#111827;font-size:.9rem;}
.od-err{font-size:.78rem;color:#ef4444;margin:0;}
.od-factions{display:flex;gap:8px;justify-content:flex-end;}
.od-btn-ghost{
  height:42px;padding:0 20px;border-radius:999px;border:1px solid #ebe7f7;background:#fff;color:#374151;
  font-family:inherit;font-size:.85rem;font-weight:600;cursor:pointer;
}
.od-btn-ghost:hover{background:#f4f1fe;color:#894bf4;}

.od-foot{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  border-top:1px solid #f1ecfd;padding:12px 18px;background:#fff;
  font-size:.8rem;color:#6b7280;
}
.od-foot strong{color:#111827;}
.od-pg{display:flex;align-items:center;gap:16px;flex-wrap:wrap;}
.od-rpp{display:flex;align-items:center;gap:8px;}
.od-rpp select{
  height:34px;padding:0 12px;border:1px solid #ebe7f7;border-radius:999px;background:#fff;
  font-family:inherit;font-size:.8rem;font-weight:600;color:#111827;outline:none;cursor:pointer;
}
.od-rpp select:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-pgb{
  width:34px;height:34px;border-radius:50%;border:1px solid #ebe7f7;background:#fff;color:#6b7280;
  display:flex;align-items:center;justify-content:center;cursor:pointer;
}
.od-pgb:hover:not(:disabled){background:#f4f1fe;color:#894bf4;}
.od-pgb:disabled{color:#c9c4d9;cursor:not-allowed;}
.od-pgb:focus-visible{outline:2px solid #894bf4;outline-offset:2px;}
.od-empty{padding:48px 20px;text-align:center;color:#9ca3af;font-size:.9rem;}

/* design 3: customer first */
.od-grid{min-width:980px;font-variant-numeric:tabular-nums;font-family:'Inter','Cairo',sans-serif;}
.od-grid .od-row{grid-template-columns:24px minmax(240px,2fr) minmax(180px,1.5fr) 1.1fr 1fr 1fr minmax(110px,.9fr);gap:16px;padding:14px 20px;}
.od-grid .od-row--head{padding:14px 20px;background:#faf9ff;}
.od-grid :is(.od-name,.od-pname,.od-dv,.od-asg-btn){font-weight:500;}
.od-grid .od-av{width:40px;height:40px;}
.od-grid .od-thumb{width:44px;height:44px;border-radius:12px;overflow:hidden;}
.od-thumb img{width:100%;height:100%;object-fit:cover;}
.od-sub2{display:flex;align-items:center;gap:6px;margin-top:4px;font-size:.76rem;color:#6b6880;white-space:nowrap;}
.od-grid .od-num{display:inline;font-size:.76rem;font-weight:500;color:#6b6880;}
.od-grid .od-st{background:transparent!important;border-color:transparent!important;padding:0;font-weight:600;}
.od-grid .od-age{margin-top:0;padding-left:12px;}
.od-grid .od-age i{display:none;}
.od-cur{font-size:.7rem;font-weight:500;color:#6b6880;}
.od-total .od-date{font-weight:400;}

/* footer: design C */
.od-foot{padding:16px 20px;font-family:'Inter','Cairo',sans-serif;font-variant-numeric:tabular-nums;}
.od-foot b{font-weight:600;color:#1c1830;}
.od-prog{width:260px;max-width:100%;}
.od-prog__txt{display:flex;justify-content:space-between;gap:12px;font-size:.78rem;font-weight:500;color:#6b6880;}
.od-prog__track{height:5px;margin-top:9px;border-radius:99px;background:#ede9fe;overflow:hidden;}
.od-prog__track i{display:block;height:100%;border-radius:99px;background:#894bf4;transition:width .2s;}
.od-nav{display:flex;align-items:center;gap:6px;padding:4px;border-radius:999px;background:#f6f4fd;font-weight:600;color:#1c1830;}
.od-nav .od-pgb{border:0;}

@media (max-width:1100px){
  .od-stats{grid-template-columns:repeat(2,minmax(0,1fr));}
  .od-stats > .od-dsel{grid-column:1 / -1;height:auto;}
  .od-stats .od-dsel__btn{min-height:46px;border-radius:999px;}
}
@media (max-width:768px){
  .od-page{padding:14px;border-radius:16px;}
  .od-f2{grid-template-columns:1fr;}
  .od-sc{padding:14px 16px 12px;}
  .od-sc__v{font-size:1.6rem;}
}
`;

// ── Icons ──────────────────────────────────────────────────────
const ico = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", viewBox: "0 0 24 24" };
const IconRefresh = () => (
  <svg width="18" height="18" {...ico}>
    <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
  </svg>
);
const IconSearch = () => (
  <svg width="18" height="18" {...ico}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
);
const IconShip = () => (
  <svg width="16" height="16" {...ico}>
    <rect x="1" y="3" width="15" height="13" rx="1" /><path d="M16 8h4l3 3v5h-7V8z" />
    <circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
  </svg>
);
const IconCheck = () => (<svg width="16" height="16" {...ico} strokeWidth={2.5}><polyline points="20 6 9 17 4 12" /></svg>);
const IconDownload = () => (
  <svg width="18" height="18" {...ico}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);
const IconEye = () => (
  <svg width="16" height="16" {...ico}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
);
const IconX     = () => (<svg width="16" height="16" {...ico} strokeWidth={2.5}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>);
const IconImage = () => (
  <svg width="18" height="18" {...ico}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
);
const IconChev = () => (<svg width="13" height="13" {...ico} strokeWidth={2.5}><polyline points="6 9 12 15 18 9" /></svg>);
const IconPrev  = () => (<svg width="16" height="16" {...ico}><polyline points="15 18 9 12 15 6" /></svg>);
const IconNext  = () => (<svg width="16" height="16" {...ico}><polyline points="9 18 15 12 9 6" /></svg>);
const IconPlus  = () => (<svg width="16" height="16" {...ico} strokeWidth={2.5}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>);

const IconCart = () => (
  <svg width="16" height="16" {...ico}><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" /></svg>
);
const IconPercent = () => (
  <svg width="16" height="16" {...ico}><line x1="19" y1="5" x2="5" y2="19" /><circle cx="6.5" cy="6.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /></svg>
);
const IconXCircle = () => (
  <svg width="16" height="16" {...ico}><circle cx="12" cy="12" r="9" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" /></svg>
);
const IconUser = () => (
  <svg width="16" height="16" {...ico}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
);
const IconMonitor = () => (
  <svg width="16" height="16" {...ico}><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>
);
const IconTag = () => (
  <svg width="16" height="16" {...ico}><circle cx="12" cy="12" r="9" /><polyline points="8 12 11 15 16 9" /></svg>
);
const IconCal = () => (
  <svg width="16" height="16" {...ico}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
);
const IconPin = () => (
  <svg width="16" height="16" {...ico}><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
);
const IconBox = () => (
  <svg width="16" height="16" {...ico}>
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);
const IconCopy = () => (
  <svg width="16" height="16" {...ico}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
);

// صورة المنتج: نجربو الروابط وحدة وحدة، وإذا كامل فشلو تبان الأيقونة
function Thumb({ sources }) {
  const list = [...new Set(sources.filter(Boolean))];
  const [failed, setFailed] = useState([]);
  const src = list.find(u => !failed.includes(u));
  return (
    <span className="od-thumb">
      {src
        ? <img src={src} alt="" onError={() => setFailed(f => [...f, src])} />
        : <IconImage />}
    </span>
  );
}

// نص المنتجات لسطر واحد (للتصدير والتفاصيل)
const itemsText = (o) =>
  o.items?.length > 0
    ? o.items.map(it => `${it.name} x${it.quantity}${(it.color || it.size) ? ` (${[it.color, it.size].filter(Boolean).join(" / ")})` : ""}`).join(" | ")
    : (o.productId?.name || "");

const NEXT_STATUS = {
  pending:   ["shipped", "cancelled"],
  shipped:   ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

const orderNo = (o) => `#${String(o._id || "").slice(-6).toUpperCase()}`;

const pad2 = (n) => String(n).padStart(2, "0");
const fmtDate = (v) => {
  const d = new Date(v);
  if (isNaN(d)) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

const daysSince = (v) => {
  const ts = new Date(v).getTime();
  if (!ts) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
};

const PAGE_SIZES = [10, 20, 50, 100];

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const StatusBadge = ({ status, t }) => {
  const cfg = STATUS_CONFIG[status] || { label: status, color: "#6b7280", bg: "#f3f4f6", border: "#e5e7eb" };
  return (
    <span className="od-badge" style={{ background: cfg.bg, color: cfg.color, borderColor: cfg.border }}>
      <i />
      {t(cfg.label)}
    </span>
  );
};

// ── Status cell: pill + dropdown + age ─────────────────────────
function StatusCell({ order, t, onChange }) {
  const cfg  = STATUS_CONFIG[order.status] || { label: order.status, color: "#6b7280", bg: "#f3f4f6", border: "#e5e7eb" };
  const next = NEXT_STATUS[order.status] || [];
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);

  useEffect(() => {
    if (!pos) return;
    const close  = () => setPos(null);
    const onDown = (e) => {
      if (e.target.closest?.(".od-smenu")) return;
      if (btnRef.current && btnRef.current.contains(e.target)) return;
      setPos(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setPos(null); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) return setPos(null);
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left });
  };

  const pillStyle = { background: cfg.bg, color: cfg.color, borderColor: cfg.border };
  const days = daysSince(order.createdAt);

  return (
    <div>
      {next.length > 0 ? (
        <button
          ref={btnRef} type="button" className="od-st" style={pillStyle}
          onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos}
        >
          <i />{t(cfg.label)}<IconChev />
        </button>
      ) : (
        <span className="od-st od-st--static" style={pillStyle}><i />{t(cfg.label)}</span>
      )}

      <div className="od-age">
        <i style={{ background: cfg.color }} />
        {days === 0 ? t("today") : `${t("for")} ${days} ${days === 1 ? t("day") : t("days")}`}
      </div>

      {pos && createPortal(
        <div className="od-smenu" style={{ top: pos.top, left: pos.left }} role="menu">
          {next.map(st => (
            <button key={st} type="button" role="menuitem"
              onClick={() => { setPos(null); onChange(order._id, st); }}>
              <i style={{ background: STATUS_CONFIG[st].color }} />
              {t(STATUS_CONFIG[st].label)}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Date dropdown ──────────────────────────────────────────────
function DateSelect({ value, onChange, options, ariaLabel, t }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey  = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((o) => o.key === value) || options[0];

  return (
    <div className={`od-dsel${open ? " is-open" : ""}`} ref={ref}>
      <button
        type="button"
        className="od-dsel__btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <svg width="16" height="16" {...ico}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        <span>{t(current.label)}</span>
        <svg className="od-dsel__chev" width="13" height="13" {...ico} strokeWidth={2.5}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div className="od-dsel__menu" role="listbox">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="option"
              aria-selected={o.key === value}
              className={`od-dsel__item${o.key === value ? " od-dsel__item--on" : ""}`}
              onClick={() => { onChange(o.key); setOpen(false); }}
            >
              <span>{t(o.label)}</span>
              {o.key === value && (
                <svg width="15" height="15" {...ico} strokeWidth={2.5}>
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Stats helpers ──────────────────────────────────────────────
// "Confirmed" = the merchant accepted the order (shipped or delivered)
const isConfirmed = (o) => o.status === "shipped" || o.status === "delivered";

const calcMetrics = (list) => {
  const total     = list.length;
  const confirmed = list.filter(isConfirmed).length;
  const cancelled = list.filter(o => o.status === "cancelled").length;
  return { total, confirmed, cancelled, rate: total ? Math.round((confirmed / total) * 100) : 0 };
};

const SPARK_POINTS = 8;
const buildSeries = (list, from, to) => {
  const span = Math.max(1, to - from);
  const buckets = Array.from({ length: SPARK_POINTS }, () => []);
  list.forEach(o => {
    const ts = new Date(o.createdAt).getTime();
    if (!ts || ts < from || ts >= to) return;
    const i = Math.min(SPARK_POINTS - 1, Math.floor(((ts - from) / span) * SPARK_POINTS));
    buckets[i].push(o);
  });
  let lastRate = 0;
  const rate = buckets.map(b => {
    if (b.length) lastRate = Math.round((b.filter(isConfirmed).length / b.length) * 100);
    return lastRate;
  });
  return {
    total:     buckets.map(b => b.length),
    confirmed: buckets.map(b => b.filter(isConfirmed).length),
    cancelled: buckets.map(b => b.filter(o => o.status === "cancelled").length),
    rate,
  };
};

const pctDelta = (cur, prev) => (prev === 0 ? null : Math.round(((cur - prev) / prev) * 100));
const fmtSigned = (n, suffix = "") => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${suffix}`;
const mkDelta = (n, suffix, goodWhenUp) => {
  if (n === null) return { text: "—", tone: "flat" };
  const tone = n === 0 ? "flat" : (n > 0) === goodWhenUp ? "good" : "bad";
  return { text: fmtSigned(n, suffix), tone };
};

const normPhone = (p) => String(p || "").replace(/\s/g, "");
const orderProducts = (o) =>
  (o.items?.length ? o.items.map(it => it.name) : [o.productId?.name]).filter(Boolean);

// ── Stat card tones (color encodes meaning) ────────────────────
const STAT_TONES = {
  total:     { bg: "#EEEDFE", fg: "#534AB7", spark: "#7F77DD", icon: <IconCart /> },
  confirmed: { bg: "#EAF3DE", fg: "#3B6D11", spark: "#639922", icon: <IconTag /> },
  rate:      { bg: "#E6F1FB", fg: "#185FA5", spark: "#378ADD", icon: <IconPercent /> },
  cancelled: { bg: "#FBEAF0", fg: "#993556", spark: "#D4537E", icon: <IconXCircle /> },
};

// ── Sparkline ──────────────────────────────────────────────────
function Sparkline({ data, color }) {
  const W = 120, H = 30, P = 3;
  const max  = Math.max(...data);
  const min  = Math.min(...data);
  const flat = max === min;
  const pts = data.map((v, i) => [
    (i / (data.length - 1)) * (W - 2 * P) + P,
    flat ? H / 2 : H - P - ((v - min) / (max - min)) * (H - 2 * P),
  ]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const cx = (pts[i - 1][0] + pts[i][0]) / 2;
    d += ` C${cx},${pts[i - 1][1]} ${cx},${pts[i][1]} ${pts[i][0]},${pts[i][1]}`;
  }
  return (
    <svg className="od-sc__spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function StatCard({ label, value, delta, series, tone, t }) {
  return (
    <div className="od-sc">
      <div className="od-sc__top">
        <span className="od-sc__ic" style={{ background: tone.bg, color: tone.fg }}>{tone.icon}</span>
        <p className="od-sc__l">{t(label)}</p>
      </div>
      <p className="od-sc__v">{value}</p>
      <p className={`od-sc__d od-sc__d--${delta ? delta.tone : "flat"}`}>
        {delta
          ? <>{delta.text}{delta.text !== "—" && <span className="od-sc__vs"> {t("vs previous")}</span>}</>
          : t("All time")}
      </p>
      <Sparkline data={series} color={tone.spark} />
    </div>
  );
}

// ── Filter chips ───────────────────────────────────────────────
function FilterChip({ label, icon, options, selected, onChange, searchable, single, t }) {
  const [pos, setPos] = useState(null);
  const [q, setQ]     = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!pos) return;
    const close = (e) => {
      const el = e?.target;
      if (el && el.closest && el.closest(".od-fpop")) return;
      setPos(null);
    };
    const onDown = (e) => {
      if (e.target.closest?.(".od-fpop")) return;
      if (wrapRef.current && wrapRef.current.contains(e.target)) return;
      setPos(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setPos(null); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) { setPos(null); return; }
    const r = wrapRef.current.getBoundingClientRect();
    setQ("");
    setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - 276)) });
  };

  const active     = selected.length > 0;
  const firstLabel = options.find(o => o.value === selected[0])?.label ?? selected[0];
  const text       = active
    ? `${t(label)}: ${firstLabel}${selected.length > 1 ? ` +${selected.length - 1}` : ""}`
    : t(label);

  const toggleVal = (v) => {
    if (single) { onChange(selected.includes(v) ? [] : [v]); setPos(null); return; }
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);
  };

  const needle = q.trim().toLowerCase();
  const shown  = needle ? options.filter(o => o.label.toLowerCase().includes(needle)) : options;

  return (
    <div className={`od-fc${active ? " is-on" : ""}${pos ? " is-open" : ""}`} ref={wrapRef}>
      <button type="button" className="od-fc__main" onClick={toggle} aria-haspopup="listbox" aria-expanded={!!pos}>
        {active ? icon : <IconPlus />}
        <span className="od-fc__t">{text}</span>
      </button>
      {active && (
        <button type="button" className="od-fc__x" onClick={() => onChange([])} title={t("Clear")} aria-label={t("Clear")}>
          <IconX />
        </button>
      )}

      {pos && createPortal(
        <div className="od-fpop" style={{ top: pos.top, left: pos.left }} role="listbox" aria-multiselectable="true">
          {searchable && (
            <label className="od-fpop__search">
              <IconSearch />
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t("Search")} />
            </label>
          )}
          <div className="od-fpop__list">
            {shown.length === 0 ? (
              <div className="od-fpop__empty">{t("No options")}</div>
            ) : shown.map(o => (
              <label className="od-fpop__item" key={o.value}>
                <input type="checkbox" className="od-cb" checked={selected.includes(o.value)} onChange={() => toggleVal(o.value)} />
                <span className="od-fpop__lbl">{o.label}</span>
                {o.count !== undefined && <span className="od-fpop__n">{o.count}</span>}
              </label>
            ))}
          </div>
          <div className="od-fpop__foot">
            <button type="button" className="od-fpop__clear" disabled={!active} onClick={() => onChange([])}>
              {t("Clear")}
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function ToggleChip({ label, icon, on, onToggle, t }) {
  return (
    <div className={`od-fc${on ? " is-on" : ""}`}>
      <button type="button" className="od-fc__main" onClick={onToggle} aria-pressed={on}>
        {on ? icon : <IconPlus />}
        <span className="od-fc__t">{t(label)}</span>
      </button>
      {on && (
        <button type="button" className="od-fc__x" onClick={onToggle} title={t("Clear")} aria-label={t("Clear")}>
          <IconX />
        </button>
      )}
    </div>
  );
}

// ── Assignee cell: avatar/plus + team menu ─────────────────────
const AVATAR_TONES = [
  ["#EEEDFE", "#3C3489"], ["#E1F5EE", "#085041"], ["#FAECE7", "#712B13"], ["#FBEAF0", "#72243E"],
  ["#E6F1FB", "#0C447C"], ["#EAF3DE", "#27500A"], ["#FAEEDA", "#633806"],
];
const avatarTone = (name) => {
  let h = 0;
  for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [background, color] = AVATAR_TONES[h % AVATAR_TONES.length];
  return { background, color };
};
const initials = (name) =>
  String(name || "").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();

function AssigneeCell({ order, team, t, onAssign, onAdd, onRemove }) {
  const [pos,  setPos]  = useState(null);
  const [name, setName] = useState("");
  const btnRef = useRef(null);

  useEffect(() => {
    if (!pos) return;
    const close = (e) => {
      const el = e?.target;
      if (el && el.closest && el.closest(".od-amenu")) return;
      setPos(null);
    };
    const onDown = (e) => {
      if (e.target.closest?.(".od-amenu")) return;
      if (btnRef.current && btnRef.current.contains(e.target)) return;
      setPos(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setPos(null); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) { setPos(null); return; }
    const r = btnRef.current.getBoundingClientRect();
    setName("");
    setPos({ top: r.bottom + 6, left: Math.max(12, Math.min(r.left, window.innerWidth - 272)) });
  };

  const pick = (value) => { setPos(null); onAssign(order._id, value); };

  const submitNew = async (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const saved = await onAdd(n);
    if (saved) pick(saved);
  };

  return (
    <div style={{ minWidth: 0 }}>
      {order.assignee ? (
        <button ref={btnRef} type="button" className="od-asg-btn" onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos}>
          <span className="od-av-sm" style={avatarTone(order.assignee)}>{initials(order.assignee)}</span>
          <span className="od-asg-name">{order.assignee}</span>
        </button>
      ) : (
        <button ref={btnRef} type="button" className="od-asg" onClick={toggle} title={t("Assignee")} aria-label={t("Assignee")} aria-haspopup="menu" aria-expanded={!!pos}>
          <IconPlus />
        </button>
      )}

      {pos && createPortal(
        <div className="od-smenu od-amenu" style={{ top: pos.top, left: pos.left }} role="menu">
          {order.assignee && (
            <button type="button" role="menuitem" onClick={() => pick("")}>{t("Unassign")}</button>
          )}
          {team.length === 0 && <p className="od-amenu__empty">{t("No team members yet")}</p>}
          {team.map(m => (
            <div className="od-amenu__row" key={m._id}>
              <button type="button" role="menuitem" className={m.name === order.assignee ? "is-on" : ""} onClick={() => pick(m.name)}>
                <span className="od-av-sm" style={avatarTone(m.name)}>{initials(m.name)}</span>
                <span className="od-asg-name">{m.name}</span>
              </button>
              <button type="button" className="od-amenu__x" title={t("Remove")} aria-label={t("Remove")} onClick={() => onRemove(m._id)}>
                <IconX />
              </button>
            </div>
          ))}
          <form className="od-amenu__add" onSubmit={submitNew}>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder={t("Add team member")} aria-label={t("Add team member")} />
            <button type="submit" className="od-amenu__go" aria-label={t("Add")}><IconPlus /></button>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Create Order modal ─────────────────────────────────────────
const emptyLine = () => ({ productId: "", quantity: 1, color: "", size: "" });

function CreateOrderModal({ t, lang, onClose, onCreated }) {
  const [products,   setProducts]   = useState([]);
  const [loadingP,   setLoadingP]   = useState(true);
  const [name,       setName]       = useState("");
  const [phone,      setPhone]      = useState("");
  const [city,       setCity]       = useState("");
  const [commune,    setCommune]    = useState("");
  const [address,    setAddress]    = useState("");
  const [deliveryType, setDeliveryType] = useState("home");
  const [note,       setNote]       = useState("");
  const [lines,      setLines]      = useState([emptyLine()]);
  const [error,      setError]      = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${API()}/api/products/my-products`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const data = await res.json();
        if (alive && res.ok && Array.isArray(data)) setProducts(data);
      } catch { /* ignore */ }
      finally { if (alive) setLoadingP(false); }
    })();
    return () => { alive = false; };
  }, []);

  const productById = (id) => products.find(p => p._id === id);

  const setLine = (idx, patch) =>
    setLines(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const addLine    = () => setLines(prev => [...prev, emptyLine()]);
  const removeLine = (idx) => setLines(prev => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));

  const cityObj  = ALGERIAN_CITIES.find(c => c.name === city);
  const shipping = cityObj ? cityObj.price : 0;
  const itemsTotal = lines.reduce((sum, l) => {
    const p = productById(l.productId);
    return sum + (p ? (p.currentPrice || 0) * Math.max(1, Number(l.quantity) || 1) : 0);
  }, 0);
  const total = itemsTotal + (cityObj ? shipping : 0);

  const submit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanPhone = phone.trim().replace(/\s/g, "");
    if (!name.trim())                          return setError(t("Enter the customer name"));
    if (!ALGERIAN_PHONE_REGEX.test(cleanPhone)) return setError(t("Enter a valid Algerian phone number (e.g. 0550123456)"));
    if (!city)                                 return setError(t("Choose a wilaya"));

    const picked = lines.filter(l => l.productId);
    if (picked.length === 0)                   return setError(t("Add at least one product"));

    for (const l of picked) {
      const p = productById(l.productId);
      if (!p) return setError(t("Add at least one product"));
      if (p.colors?.length > 0 && !l.color) return setError(`${t("Choose a color for")} ${p.name}`);
      if (p.sizes?.length  > 0 && !l.size)  return setError(`${t("Choose a size for")} ${p.name}`);
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API()}/api/orders/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          customerName: name.trim(),
          phone:        cleanPhone,
          shippingCity: city,
          municipality: commune.trim(),
          address:      address.trim(),
          note:         note.trim(),
          deliveryType,
          createdVia:   "dashboard",
          items: picked.map(l => ({
            productId: l.productId,
            quantity:  Math.max(1, Number(l.quantity) || 1),
            color:     l.color || null,
            size:      l.size  || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.message || t("Something went wrong ❌")); return; }
      onCreated();
    } catch {
      setError(t("Connection error ❌"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="od-ov" onClick={onClose}>
      <form
        className="od-modal od-modal--wide"
        role="dialog" aria-modal="true" aria-label={t("Create Order")}
        onClick={e => e.stopPropagation()}
        onSubmit={submit}
        noValidate
      >
        <div className="od-modal__head">
          <h2 className="od-modal__title">{t("Create Order")}</h2>
          <button type="button" className="od-circ" style={{ width: 36, height: 36 }} onClick={onClose} title={t("Close")} aria-label={t("Close")}>
            <IconX />
          </button>
        </div>

        <div className="od-form">
          <div className="od-f2">
            <label className="od-fld">
              <span className="od-lbl">{t("Customer")}</span>
              <input className="od-inp" value={name} onChange={e => setName(e.target.value)} placeholder={t("Customer")} />
            </label>
            <label className="od-fld">
              <span className="od-lbl">{t("Phone")}</span>
              <input className="od-inp" dir="ltr" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0550123456" />
            </label>
          </div>

          <div className="od-f2">
            <label className="od-fld">
              <span className="od-lbl">{t("Wilaya")}</span>
              <select className="od-inp" value={city} onChange={e => setCity(e.target.value)}>
                <option value="">{t("Choose a wilaya")}</option>
                {ALGERIAN_CITIES.map(c => (
                  <option key={c.id} value={c.name}>{c.id} - {lang === "ar" ? c.name : c.en}</option>
                ))}
              </select>
            </label>
            <label className="od-fld">
              <span className="od-lbl">{t("Commune")}</span>
              <input className="od-inp" value={commune} onChange={e => setCommune(e.target.value)} />
            </label>
          </div>

          <label className="od-fld">
            <span className="od-lbl">{t("Address")}</span>
            <input className="od-inp" value={address} onChange={e => setAddress(e.target.value)} />
          </label>

          <label className="od-fld">
            <span className="od-lbl">{t("Delivery Type")}</span>
            <select className="od-inp" value={deliveryType} onChange={e => setDeliveryType(e.target.value)}>
              {Object.entries(DELIVERY_TYPES).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
            </select>
          </label>

          <div className="od-fld">
            <span className="od-lbl">{t("Product")}</span>
            {loadingP ? (
              <span style={{ fontSize: ".8rem", color: "#9ca3af" }}>{t("Loading orders...")}</span>
            ) : products.length === 0 ? (
              <span style={{ fontSize: ".8rem", color: "#9ca3af" }}>{t("No products found")}</span>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {lines.map((l, idx) => {
                  const p = productById(l.productId);
                  return (
                    <div className="od-line" key={idx}>
                      <select
                        className="od-inp"
                        value={l.productId}
                        onChange={e => setLine(idx, { productId: e.target.value, color: "", size: "" })}
                      >
                        <option value="">{t("Choose a product")}</option>
                        {products.map(pr => (
                          <option key={pr._id} value={pr._id} disabled={(pr.stock ?? 0) <= 0}>
                            {pr.name} — {(pr.currentPrice || 0).toLocaleString("en-US")} DA{(pr.stock ?? 0) <= 0 ? ` (${t("Out of stock")})` : ""}
                          </option>
                        ))}
                      </select>
                      <input
                        className="od-inp" type="number" min="1" max={p?.stock || undefined}
                        value={l.quantity}
                        onChange={e => setLine(idx, { quantity: e.target.value })}
                        aria-label={t("Quantity")}
                      />
                      <button
                        type="button" className="od-ib od-ib--no"
                        onClick={() => removeLine(idx)}
                        disabled={lines.length === 1}
                        title={t("Remove")} aria-label={t("Remove")}
                      >
                        <IconX />
                      </button>

                      {p && (p.colors?.length > 0 || p.sizes?.length > 0) && (
                        <div className="od-line__opts">
                          {p.colors?.length > 0 && (
                            <select className="od-inp" value={l.color} onChange={e => setLine(idx, { color: e.target.value })}>
                              <option value="">{t("Color")}</option>
                              {p.colors.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                            </select>
                          )}
                          {p.sizes?.length > 0 && (
                            <select className="od-inp" value={l.size} onChange={e => setLine(idx, { size: e.target.value })}>
                              <option value="">{t("Size")}</option>
                              {p.sizes.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" className="od-add" onClick={addLine}>
                  <IconPlus /> {t("Add product")}
                </button>
              </div>
            )}
          </div>

          <label className="od-fld">
            <span className="od-lbl">{t("Note")}</span>
            <textarea className="od-inp od-inp--area" value={note} onChange={e => setNote(e.target.value)} />
          </label>

          <div className="od-sum">
            <div className="od-sum__row"><span>{t("Products")}</span><span>{itemsTotal.toLocaleString("en-US")} DA</span></div>
            <div className="od-sum__row"><span>{t("Shipping")}</span><span>{cityObj ? `${shipping.toLocaleString("en-US")} DA` : "—"}</span></div>
            <div className="od-sum__row od-sum__row--tot"><span>{t("Total")}</span><span>{total.toLocaleString("en-US")} DA</span></div>
          </div>

          {error && <p className="od-err" role="alert">{error}</p>}

          <div className="od-factions">
            <button type="button" className="od-btn-ghost" onClick={onClose}>{t("Cancel")}</button>
            <button type="submit" className="od-btn-create" disabled={submitting}>
              {submitting ? t("Creating...") : t("Create Order")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

const OrdersManagement = () => {
  const { t, lang } = usePrefs();
  const [orders,  setOrders]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");
  const [notif,   setNotif]   = useState(null);
  // فلتر الحالة (متعدد) — مشترك بين التبويبات والشريحة، ويقبل ?status= من رابط الداشبورد
  const [statusSel, setStatusSel] = useState(() => {
    const s = new URLSearchParams(window.location.search).get("status");
    return STATUS_CONFIG[s] ? [s] : [];
  });
  const [period,  setPeriod]  = useState("all");
  const [query,   setQuery]   = useState("");
  const [wilayas, setWilayas]  = useState([]);      // فلتر الولايات (متعدد)
  const [prodsSel, setProdsSel] = useState([]);     // فلتر المنتجات (متعدد)
  const [dupOnly, setDupOnly]  = useState(false);   // الطلبات المكررة (نفس الهاتف)
  const [assigneeSel,  setAssigneeSel]  = useState([]);
  const [confirmerSel, setConfirmerSel] = useState([]);
  const [deliverySel,  setDeliverySel]  = useState([]);
  const [viaSel,       setViaSel]       = useState([]);
  const [team,         setTeam]         = useState([]); // أعضاء فريق المتجر
  const [detail,  setDetail]  = useState(null);   // الطلب المعروض في نافذة التفاصيل
  const [creating, setCreating] = useState(false); // نافذة إنشاء طلب
  const [selected, setSelected] = useState(() => new Set()); // الطلبات المحددة (checkbox)
  const [page,     setPage]     = useState(1);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pageSize, setPageSize] = useState(20);

  const notify = (msg, type = "success") => {
    setNotif({ msg, type });
    setTimeout(() => setNotif(null), 3000);
  };

  const fetchOrders = async () => {
    try {
      setLoading(true); setError("");
      const res = await fetch(`${API()}/api/orders/my-orders`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setOrders(data);
    } catch { setError("Failed to load orders ❌"); }
    finally  { setLoading(false); }
  };

  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const res = await fetch(`${API()}/api/orders/update-status/${orderId}`, {
        method:  "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body:    JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) return notify(data.message || "Something went wrong ❌", "error");
      setOrders(prev => prev.map(o => o._id === orderId
        ? { ...o, status: newStatus, confirmedBy: data.order?.confirmedBy ?? o.confirmedBy }
        : o));
      notify("Status updated ✅");
    } catch { notify("Connection error ❌", "error"); }
  };

  const authHeaders = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` });

  const fetchTeam = async () => {
    try {
      const res  = await fetch(`${API()}/api/orders/team`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setTeam(data);
    } catch { /* ignore */ }
  };

  // يرجع الاسم المحفوظ، ولا null إذا فشل
  const addMember = async (name) => {
    try {
      const res  = await fetch(`${API()}/api/orders/team`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ name }) });
      const data = await res.json();
      if (!res.ok) { notify(data.message || "Something went wrong ❌", "error"); return null; }
      setTeam(data);
      return data.find(m => m.name.toLowerCase() === name.toLowerCase())?.name || null;
    } catch { notify("Connection error ❌", "error"); return null; }
  };

  const removeMember = async (memberId) => {
    try {
      const res  = await fetch(`${API()}/api/orders/team/${memberId}`, { method: "DELETE", headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) return notify(data.message || "Something went wrong ❌", "error");
      setTeam(data);
    } catch { notify("Connection error ❌", "error"); }
  };

  const assignOrder = async (orderId, assignee) => {
    try {
      const res  = await fetch(`${API()}/api/orders/assign/${orderId}`, { method: "PUT", headers: authHeaders(), body: JSON.stringify({ assignee }) });
      const data = await res.json();
      if (!res.ok) return notify(data.message || "Something went wrong ❌", "error");
      setOrders(prev => prev.map(o => o._id === orderId ? { ...o, assignee: data.order?.assignee ?? assignee } : o));
      notify("Assignee updated ✅");
    } catch { notify("Connection error ❌", "error"); }
  };

  useEffect(() => { fetchOrders(); fetchTeam(); }, []);

  // Escape يسكر النوافذ
  useEffect(() => {
    if (!detail) return;
    const onKey = (e) => { if (e.key === "Escape") setDetail(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  useEffect(() => {
    if (!creating) return;
    const onKey = (e) => { if (e.key === "Escape") setCreating(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [creating]);

  useEffect(() => { setPage(1); }, [statusSel, period, query, pageSize, wilayas, prodsSel, dupOnly, assigneeSel, confirmerSel, deliverySel, viaSel]);

  if (loading) return (
    <div className="pp-loading">
      <div className="pp-spinner" />
      <p>{t("Loading orders...")}</p>
    </div>
  );

  if (error) return (
    <div className="pp-empty">
      <span>⚠️</span>
      <p style={{ color: "#ef4444" }}>{t(error)}</p>
      <button className="pp-btn pp-btn--primary" onClick={fetchOrders}>{t("Try again")}</button>
    </div>
  );

  // ── الفترة + الفترة السابقة (للمقارنة) ──
  const now       = Date.now();
  const periodDef = PERIODS.find(p => p.key === period) || PERIODS[0];
  const range     = periodDef.range ? periodDef.range(now) : null;
  const prevRange = range ? { from: range.from - (range.to - range.from), to: range.from } : null;
  const inRange   = (list, r) => (r
    ? list.filter(o => { const ts = new Date(o.createdAt).getTime(); return ts >= r.from && ts < r.to; })
    : list);

  // ── الطلبات المكررة: نفس رقم الهاتف في أكثر من طلب ──
  const phoneCount = {};
  orders.forEach(o => { const p = normPhone(o.phone); if (p) phoneCount[p] = (phoneCount[p] || 0) + 1; });
  const isDup = (o) => (phoneCount[normPhone(o.phone)] || 0) > 1;

  // ── خيارات الفلاتر ──
  const wilayaMap = new Map();
  const productMap = new Map();
  orders.forEach(o => {
    if (o.shippingCity) wilayaMap.set(o.shippingCity, (wilayaMap.get(o.shippingCity) || 0) + 1);
    new Set(orderProducts(o)).forEach(n => productMap.set(n, (productMap.get(n) || 0) + 1));
  });
  const byCountThenLabel = (a, b) => b.count - a.count || a.label.localeCompare(b.label);
  const countBy = (keyFn) => {
    const m = new Map();
    orders.forEach(o => { const k = keyFn(o); m.set(k, (m.get(k) || 0) + 1); });
    return m;
  };
  const assigneeCount  = countBy(o => o.assignee || NONE);
  const confirmerCount = countBy(o => o.confirmedBy || NONE);
  const deliveryCount  = countBy(o => o.deliveryType || "home");
  const viaCount       = countBy(o => o.createdVia || "store");
  const personLabel    = (v) => (v === NONE ? null : v === "Owner" ? t("Owner") : v);
  const personOpts = (countMap, noneLabel, extraNames = []) => {
    const names = new Set([...extraNames, ...[...countMap.keys()].filter(k => k !== NONE)]);
    const list = [...names]
      .map(v => ({ value: v, label: personLabel(v), count: countMap.get(v) || 0 }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [{ value: NONE, label: t(noneLabel), count: countMap.get(NONE) || 0 }, ...list];
  };
  const assigneeOpts  = personOpts(assigneeCount, "Unassigned", team.map(m => m.name));
  const confirmerOpts = personOpts(confirmerCount, "Not confirmed");
  const deliveryOpts  = Object.entries(DELIVERY_TYPES).map(([value, label]) => ({ value, label: t(label), count: deliveryCount.get(value) || 0 }));
  const viaOpts       = Object.entries(CREATED_VIA).map(([value, label]) => ({ value, label: t(label), count: viaCount.get(value) || 0 }));

  const wilayaOpts = [...wilayaMap.entries()]
    .map(([value, count]) => ({ value, count, label: getCityLabel(value, lang) }))
    .sort(byCountThenLabel);
  const productOpts = [...productMap.entries()]
    .map(([value, count]) => ({ value, count, label: value }))
    .sort(byCountThenLabel);

  // ── فلترة: ولاية + منتج + مكرر + بحث ──
  const q = query.trim().toLowerCase();
  const matchesFilters = (o) => {
    if (wilayas.length  && !wilayas.includes(o.shippingCity)) return false;
    if (prodsSel.length && !orderProducts(o).some(n => prodsSel.includes(n))) return false;
    if (dupOnly && !isDup(o)) return false;
    if (assigneeSel.length  && !assigneeSel.includes(o.assignee || NONE))      return false;
    if (confirmerSel.length && !confirmerSel.includes(o.confirmedBy || NONE))  return false;
    if (deliverySel.length  && !deliverySel.includes(o.deliveryType || "home")) return false;
    if (viaSel.length       && !viaSel.includes(o.createdVia || "store"))      return false;
    if (!q) return true;
    const hay = [
      orderNo(o),
      o.customerName,
      o.phone,
      o.shippingCity,
      getCityLabel(o.shippingCity, "en"),
      o.assignee,
      o.confirmedBy,
      o.productId?.name,
      ...(o.items || []).map(it => it.name),
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(q);
  };

  const scoped     = inRange(orders, range).filter(matchesFilters);
  const prevScoped = prevRange ? inRange(orders, prevRange).filter(matchesFilters) : [];

  // عدّادات التبويبات (حسب الفترة والفلاتر)
  const counts = {
    all:       scoped.length,
    pending:   scoped.filter(o => o.status === "pending").length,
    shipped:   scoped.filter(o => o.status === "shipped").length,
    delivered: scoped.filter(o => o.status === "delivered").length,
    cancelled: scoped.filter(o => o.status === "cancelled").length,
  };
  const visible = statusSel.length ? scoped.filter(o => statusSel.includes(o.status)) : scoped;
  const tabOn   = (key) => (key === "all" ? statusSel.length === 0 : statusSel.length === 1 && statusSel[0] === key);
  const statusOpts = FILTERS.filter(f => f.key !== "all").map(f => ({ value: f.key, label: t(f.label), count: counts[f.key] }));
  const dateOpts   = PERIODS.filter(p => p.key !== "all").map(p => ({ value: p.key, label: t(p.label) }));

  // ── بطاقات الإحصائيات ──
  const cur  = calcMetrics(scoped);
  const prev = calcMetrics(prevScoped);
  const hasPrev = !!range && prev.total > 0;
  const seriesFrom = range
    ? range.from
    : scoped.reduce((m, o) => Math.min(m, new Date(o.createdAt).getTime() || m), now - 7 * 86400000);
  const seriesTo = Math.min(range ? range.to : now + 1, now + 1);
  const series   = buildSeries(scoped, seriesFrom, seriesTo);
  const dOf = (fn) => (range ? fn() : null);

  const statCards = [
    { key: "total",     label: "Orders",            value: String(cur.total),     color: "#894bf4", series: series.total,
      delta: dOf(() => mkDelta(pctDelta(cur.total, prev.total), "%", true)) },
    { key: "confirmed", label: "Confirmed",         value: String(cur.confirmed), color: "#894bf4", series: series.confirmed,
      delta: dOf(() => mkDelta(pctDelta(cur.confirmed, prev.confirmed), "%", true)) },
    { key: "rate",      label: "Confirmation rate", value: `${cur.rate}%`,        color: "#894bf4", series: series.rate,
      delta: dOf(() => mkDelta(hasPrev ? cur.rate - prev.rate : null, "%", true)) },
    { key: "cancelled", label: "Cancelled",         value: String(cur.cancelled), color: "#c4b5fd", series: series.cancelled,
      delta: dOf(() => mkDelta(hasPrev ? cur.cancelled - prev.cancelled : null, "", false)) },
  ];

  const hasFilters = statusSel.length > 0 || period !== "all" || wilayas.length > 0 || prodsSel.length > 0 || dupOnly
    || assigneeSel.length > 0 || confirmerSel.length > 0 || deliverySel.length > 0 || viaSel.length > 0;
  const clearAll   = () => { setStatusSel([]); setPeriod("all"); setWilayas([]); setProdsSel([]); setDupOnly(false);
    setAssigneeSel([]); setConfirmerSel([]); setDeliverySel([]); setViaSel([]); };

  // ترقيم الصفحات
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const curPage    = Math.min(page, totalPages);
  const startIdx   = (curPage - 1) * pageSize;
  const pageRows   = visible.slice(startIdx, startIdx + pageSize);
  const showFrom   = visible.length ? startIdx + 1 : 0;
  const showTo     = startIdx + pageRows.length;
  const allOnPage  = pageRows.length > 0 && pageRows.every(o => selected.has(o._id));

  const toggleOne = (id) => setSelected(prev => {
    const n = new Set(prev);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const toggleAllOnPage = () => setSelected(prev => {
    const n = new Set(prev);
    if (allOnPage) pageRows.forEach(o => n.delete(o._id));
    else           pageRows.forEach(o => n.add(o._id));
    return n;
  });

  // تصدير الطلبات الظاهرة (حسب الفلتر والبحث) إلى CSV
  // ── إجراءات جماعية على الطلبات المحددة (الظاهرة برك) ──
  const picked = visible.filter(o => selected.has(o._id));
  const eligible = (st) => picked.filter(o => (NEXT_STATUS[o.status] || []).includes(st));
  const bulkUpdate = async (st) => {
    const list = eligible(st);
    if (!window.confirm(`${t(STATUS_CONFIG[st].label)}: ${list.length} ${t("orders")}?`)) return;
    setBulkBusy(true);
    for (const o of list) await handleUpdateStatus(o._id, st);
    setSelected(new Set());
    setBulkBusy(false);
  };

  const exportCsv = () => {
    const source = selected.size > 0 ? visible.filter(o => selected.has(o._id)) : visible;
    if (source.length === 0) return notify("No orders to export ❌", "error");
    const head = ["Customer", "Phone", "Product", "Wilaya", "Address", "Amount (DA)", "Status", "Date", "Delivery type", "Assignee", "Confirmed by", "Created via"];
    const rows = source.map(o => [
      o.customerName, o.phone, itemsText(o), getCityLabel(o.shippingCity, lang), o.address,
      o.totalPrice || 0,
      STATUS_CONFIG[o.status]?.label || o.status,
      o.createdAt ? new Date(o.createdAt).toLocaleString("en-GB") : "",
      DELIVERY_TYPES[o.deliveryType] || DELIVERY_TYPES.home,
      o.assignee || "",
      o.confirmedBy || "",
      CREATED_VIA[o.createdVia] || CREATED_VIA.store,
    ]);
    const csv = "\uFEFF" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    notify("Orders exported ✅");
  };

  return (
    <div className="od-page" dir="ltr">
      <style>{CSS}</style>

      {/* Toast */}
      {notif && (
        <div className={`pp-toast pp-toast--${notif.type}`}>
          {notif.type === "success" ? "✅" : "❌"} {notif.msg}
        </div>
      )}

      {/* ══ HEADER ══ */}
      <div className="od-head">
        <h1 className="od-title">{t("Orders")}</h1>
        <div className="od-hact">
          <button className="od-circ" onClick={fetchOrders} title={t("Refresh")} aria-label={t("Refresh")}>
            <IconRefresh />
          </button>
          <button className="od-btn-create" onClick={() => setCreating(true)}>
            <IconPlus />
            {t("Create Order")}
          </button>
        </div>
      </div>

      {/* ══ STATUS PILLS ══ */}
      <div className="od-chips" role="tablist" aria-label={t("Filter by status")}>
        {FILTERS.map(f => (
          <button
            key={f.key}
            role="tab"
            aria-selected={tabOn(f.key)}
            className={`od-chip${tabOn(f.key) ? " is-on" : ""}`}
            onClick={() => setStatusSel(f.key === "all" ? [] : [f.key])}
          >
            {f.key !== "all" && <i className="od-chip__dot" style={{ background: STATUS_CONFIG[f.key].color }} />}
            {t(f.label)}
            <span className="od-chip__n">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {/* ══ STAT CARDS ══ */}
      <div className="od-stats">
        <DateSelect
          value={period}
          onChange={setPeriod}
          options={PERIODS}
          ariaLabel={t("Filter by date")}
          t={t}
        />
        {statCards.map(s => (
          <StatCard key={s.key} label={s.label} value={s.value} delta={s.delta} series={s.series} tone={STAT_TONES[s.key]} t={t} />
        ))}
      </div>

      {/* ══ SEARCH ══ */}
      <label className="od-search">
        <IconSearch />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t("Search by order number, customer, phone or product")}
        />
      </label>

      {/* ══ FILTER CHIPS ══ */}
      <div className="od-frow">
        <FilterChip label="Status" icon={<IconTag />} options={statusOpts} selected={statusSel} onChange={setStatusSel} t={t} />
        <FilterChip label="Date" icon={<IconCal />} options={dateOpts} single
          selected={period === "all" ? [] : [period]} onChange={(v) => setPeriod(v[0] || "all")} t={t} />
        <FilterChip label="Wilaya"  icon={<IconPin />} options={wilayaOpts}  selected={wilayas}  onChange={setWilayas}  searchable t={t} />
        <FilterChip label="Product" icon={<IconBox />} options={productOpts} selected={prodsSel} onChange={setProdsSel} searchable t={t} />
        <FilterChip label="Assignee"      icon={<IconUser />} options={assigneeOpts}  selected={assigneeSel}  onChange={setAssigneeSel}  searchable t={t} />
        <FilterChip label="Confirmed by"  icon={<IconTag />}  options={confirmerOpts} selected={confirmerSel} onChange={setConfirmerSel} searchable t={t} />
        <FilterChip label="Delivery Type" icon={<IconShip />} options={deliveryOpts}  selected={deliverySel}  onChange={setDeliverySel}  t={t} />
        <ToggleChip label="Duplicates" icon={<IconCopy />} on={dupOnly} onToggle={() => setDupOnly(v => !v)} t={t} />
        <FilterChip label="Created via"   icon={<IconMonitor />} options={viaOpts}    selected={viaSel}       onChange={setViaSel}       t={t} />
        {hasFilters && (
          <button type="button" className="od-clearall" onClick={clearAll}>{t("Clear all")}</button>
        )}
        <button type="button" className="od-fc od-export" onClick={exportCsv}>
          <IconDownload /> {t("Export")}
        </button>
      </div>

      {picked.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
          <strong>{picked.length} {t("selected")}</strong>
          {["shipped", "delivered", "cancelled"].map(st => eligible(st).length > 0 && (
            <button key={st} type="button" className="od-fc od-export" disabled={bulkBusy}
              style={{ color: STATUS_CONFIG[st].color }} onClick={() => bulkUpdate(st)}>
              {t(STATUS_CONFIG[st].label)} ({eligible(st).length})
            </button>
          ))}
        </div>
      )}

      {/* ══ TABLE ══ */}
      <div className="od-card">
        {visible.length === 0 ? (
          <div className="od-empty">
            {orders.length === 0 ? t("No orders yet") : t("No matching orders")}
          </div>
        ) : (
          <div className="od-scroll">
            <div className="od-grid">
              <div className="od-row od-row--head">
                <input type="checkbox" className="od-cb" checked={allOnPage} onChange={toggleAllOnPage} aria-label={t("Select all")} />
                <span>{t("Customer")}</span>
                <span>{t("Items")}</span>
                <span>{t("Delivery")}</span>
                <span>{t("Status")}</span>
                <span>{t("Assignee")}</span>
                <span className="od-th-r">{t("Total")}</span>
              </div>

              {pageRows.map(order => {
                const first = order.items?.[0];
                const extra = (order.items?.length || 0) - 1;
                const prodName = first?.name || order.productId?.name;
                const variant  = first ? [first.color, first.size].filter(Boolean).join(" · ") : "";

                return (
                  <div className={`od-row${selected.has(order._id) ? " is-sel" : ""}`} key={order._id}>

                    <input type="checkbox" className="od-cb"
                      checked={selected.has(order._id)} onChange={() => toggleOne(order._id)}
                      aria-label={t("Select order")} />

                    {/* الزبون + رقم الطلب + الهاتف */}
                    <div className="od-cust">
                      <span className="od-av" style={avatarTone(order.customerName)}>{initials(order.customerName)}</span>
                      <div style={{ minWidth: 0 }}>
                        <p className="od-name">{order.customerName}</p>
                        <div className="od-sub2">
                          <button type="button" className="od-num" onClick={() => setDetail(order)}>{orderNo(order)}</button>
                          <span>·</span>
                          <span dir="ltr">{order.phone}</span>
                        </div>
                        {isDup(order) && (
                          <span className="od-bd od-bd--amber" style={{ marginTop: 5 }}><IconCopy />{t("Duplicate")}</span>
                        )}
                      </div>
                    </div>

                    {/* المنتج: صورة + اسم + سعر */}
                    <div className="od-prod">
                      <Thumb sources={[first?.image, first?.currentImage, order.productId?.images?.[0], order.productId?.image]} />
                      <div style={{ minWidth: 0 }}>
                        <p className="od-pname">
                          {prodName || <span style={{ color: "#fca5a5" }}>{t("Deleted product")}</span>}
                          {extra > 0 && <span className="od-more"> +{extra}</span>}
                        </p>
                        {first && (
                          <p className="od-psub">
                            DZD {(first.price || 0).toLocaleString("en-US")} ×{first.quantity}
                            {variant && ` · ${variant}`}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* التوصيل */}
                    <div style={{ minWidth: 0 }}>
                      <p className="od-dv">{[getCityLabel(order.shippingCity, lang), order.municipality].filter(Boolean).join(", ") || "—"}</p>
                      <p className="od-dvs" title={order.address || undefined}>
                        {t(DELIVERY_TYPES[order.deliveryType] || DELIVERY_TYPES.home)}
                      </p>
                    </div>

                    {/* الحالة + المدة */}
                    <StatusCell order={order} t={t} onChange={handleUpdateStatus} />

                    <div style={{ minWidth: 0 }}>
                      <AssigneeCell order={order} team={team} t={t} onAssign={assignOrder} onAdd={addMember} onRemove={removeMember} />
                      {order.confirmedBy && (
                        <p className="od-dvs">{t("Confirmed by")}: {personLabel(order.confirmedBy)}</p>
                      )}
                    </div>

                    {/* المجموع + التاريخ */}
                    <div className="od-total">
                      {(order.totalPrice || 0).toLocaleString("en-US")} <span className="od-cur">DZD</span>
                      <p className="od-date">{fmtDate(order.createdAt)}</p>
                    </div>

                    {/* أزرار تظهر عند hover */}
                    <div className="od-hov">
                      {order.status === "pending" && (
                        <button type="button" className="od-ib od-ib--ok" title={t("Ship")} aria-label={t("Ship")}
                          onClick={() => handleUpdateStatus(order._id, "shipped")}>
                          <IconShip />
                        </button>
                      )}
                      {order.status === "shipped" && (
                        <button type="button" className="od-ib od-ib--ok" title={t("Mark delivered")} aria-label={t("Mark delivered")}
                          onClick={() => handleUpdateStatus(order._id, "delivered")}>
                          <IconCheck />
                        </button>
                      )}
                      <button type="button" className="od-ib od-ib--view" title={t("View details")} aria-label={t("View details")}
                        onClick={() => setDetail(order)}>
                        <IconEye />
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="od-foot">
          <div className="od-prog">
            <div className="od-prog__txt">
              <span>{t("Showing")} <b>{showFrom}–{showTo}</b></span>
              <span><b>{visible.length}</b> {t("orders")}{selected.size > 0 && <> · <b>{selected.size}</b> {t("selected")}</>}</span>
            </div>
            <div className="od-prog__track">
              <i style={{ width: `${visible.length ? (showTo / visible.length) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="od-pg">
            <label className="od-rpp">
              {t("Rows per page")}
              <select value={pageSize} onChange={e => setPageSize(Number(e.target.value))}>
                {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <div className="od-nav">
              <button type="button" className="od-pgb" onClick={() => setPage(curPage - 1)} disabled={curPage <= 1} aria-label={t("Previous page")}><IconPrev /></button>
              <span>{curPage} / {totalPages}</span>
              <button type="button" className="od-pgb" onClick={() => setPage(curPage + 1)} disabled={curPage >= totalPages} aria-label={t("Next page")}><IconNext /></button>
            </div>
          </div>
        </div>
      </div>

      {/* ══ CREATE ORDER MODAL ══ */}
      {creating && (
        <CreateOrderModal
          t={t}
          lang={lang}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            notify("Order created ✅");
            fetchOrders();
          }}
        />
      )}

      {/* ══ DETAILS MODAL ══ */}
      {detail && (
        <div className="od-ov" onClick={() => setDetail(null)}>
          <div className="od-modal" role="dialog" aria-modal="true" aria-label={t("Order details")} onClick={e => e.stopPropagation()}>
            <div className="od-modal__head">
              <h2 className="od-modal__title">{t("Order details")}</h2>
              <button className="od-circ" style={{ width: 36, height: 36 }} onClick={() => setDetail(null)} title={t("Close")} aria-label={t("Close")}>
                <IconX />
              </button>
            </div>
            <div className="od-dl">
              <div className="od-dl__row"><span className="od-dl__k">{t("Customer")}</span><span className="od-dl__v">{detail.customerName}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Phone")}</span><span className="od-dl__v od-dl__v--ltr">{detail.phone}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Wilaya")}</span><span className="od-dl__v">{getCityLabel(detail.shippingCity, lang) || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Commune")}</span><span className="od-dl__v">{detail.municipality || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Address")}</span><span className="od-dl__v">{detail.address || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Note")}</span><span className="od-dl__v">{detail.note || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Product")}</span><span className="od-dl__v">{itemsText(detail) || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Amount")}</span><span className="od-dl__v" style={{ color: "#10b981" }}>{(detail.totalPrice || 0).toLocaleString("en-US")} DA</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Status")}</span><StatusBadge status={detail.status} t={t} /></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Delivery Type")}</span><span className="od-dl__v">{t(DELIVERY_TYPES[detail.deliveryType] || DELIVERY_TYPES.home)}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Assignee")}</span><span className="od-dl__v">{detail.assignee || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Confirmed by")}</span><span className="od-dl__v">{personLabel(detail.confirmedBy) || "—"}</span></div>
              <div className="od-dl__row"><span className="od-dl__k">{t("Created via")}</span><span className="od-dl__v">{t(CREATED_VIA[detail.createdVia] || CREATED_VIA.store)}</span></div>
              {detail.createdAt && (
                <div className="od-dl__row"><span className="od-dl__k">{t("Date")}</span><span className="od-dl__v">{new Date(detail.createdAt).toLocaleString("en-GB")}</span></div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrdersManagement;