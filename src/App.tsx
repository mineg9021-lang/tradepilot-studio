import { useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Blocks, BookOpen, ChevronDown,
  CircleHelp, Command, Gauge, LayoutDashboard, LineChart, LockKeyhole,
  Menu, MoreHorizontal, Play, Radio, Settings2, ShieldCheck, Sparkles,
  Wallet, Wifi, X, Zap
} from "lucide-react";

type NavItem = { label: string; icon: typeof LayoutDashboard };

const primaryNav: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Strategy builder", icon: Blocks },
  { label: "Market watch", icon: LineChart },
  { label: "Risk controls", icon: ShieldCheck }
];

const secondaryNav: NavItem[] = [
  { label: "Activity", icon: Activity },
  { label: "Learn", icon: BookOpen },
  { label: "Settings", icon: Settings2 }
];

function App() {
  const [active, setActive] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [notice, setNotice] = useState("");

  const selectNav = (label: string) => {
    setActive(label);
    setMenuOpen(false);
    if (label !== "Overview") setNotice(label + " workspace is being prepared for the next build milestone.");
  };

  const connectDeriv = () => {
    const appId = import.meta.env.VITE_DERIV_APP_ID;
    const redirect = import.meta.env.VITE_DERIV_REDIRECT_URL || window.location.origin + "/callback";
    if (!appId) {
      setNotice("Add VITE_DERIV_APP_ID to your local .env file before connecting.");
      return;
    }
    const url = new URL("https://oauth.deriv.com/oauth2/authorize");
    url.searchParams.set("app_id", appId);
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("scope", "trade");
    window.location.assign(url.toString());
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Command size={19} strokeWidth={2.5} /></div>
          <div><strong>tradepilot<span>.</span></strong><small>STUDIO</small></div>
          <button className="mobile-close icon-button" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="workspace-switch">
          <div className="workspace-avatar">TP</div>
          <div className="workspace-copy"><strong>Personal workspace</strong><small>Starter plan</small></div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">
          {primaryNav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-link ${active === label ? "active" : ""}`} onClick={() => selectNav(label)}>
              <Icon size={18} /><span>{label}</span>{label === "Strategy builder" && <span className="nav-tag">NEW</span>}
            </button>
          ))}
        </nav>
        <div className="nav-label nav-label-spaced">YOUR SPACE</div>
        <nav className="nav-list">
          {secondaryNav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-link ${active === label ? "active" : ""}`} onClick={() => selectNav(label)}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><CircleHelp size={17} /></div><strong>Need a hand?</strong><p>Explore the quick-start guide to build your first strategy.</p><button onClick={() => selectNav("Learn")}>Open guide <ArrowUpRight size={13} /></button></div>
          <div className="profile-row"><div className="profile-avatar">M</div><div><strong>My workspace</strong><small>Local session</small></div><MoreHorizontal size={18} /></div>
        </div>
      </aside>

      {menuOpen && <button className="mobile-scrim" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><button className="mobile-menu icon-button" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button><span>Workspace</span><span className="crumb-slash">/</span><strong>{active}</strong></div>
          <div className="top-actions"><div className="system-status"><span className="status-dot" /> All systems operational</div><button className="icon-button" aria-label="Help"><CircleHelp size={18} /></button><div className="top-avatar">M</div></div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div><div className="eyebrow"><Sparkles size={13} /> YOUR TRADING WORKSPACE</div><h1>Good evening<span className="heading-period">.</span></h1><p className="subheading">Plan your next move. Keep every trade under control.</p></div>
            <div className="welcome-actions"><div className="mode-select"><span className="mode-indicator" /> <span>{demoMode ? "Demo environment" : "Live environment"}</span><button onClick={() => { setDemoMode(!demoMode); setNotice("Environment preference changed. Live trading remains locked until safety checks are implemented."); }} aria-label="Switch environment"><ChevronDown size={15} /></button></div><button className="connect-button" onClick={connectDeriv}><Wifi size={16} /> Connect Deriv</button></div>
          </section>

          {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}

          <section className="connection-banner">
            <div className="connection-symbol"><Radio size={21} /></div>
            <div className="connection-copy"><strong>Your Deriv account is not connected</strong><span>Connect a demo account to unlock market data and test your strategies safely.</span></div>
            <button onClick={connectDeriv}>Connect account <ArrowUpRight size={15} /></button>
            <div className="banner-orbit orbit-one" /><div className="banner-orbit orbit-two" />
          </section>

          <section className="metrics-grid">
            <article className="metric-card"><div className="metric-top"><span>Portfolio balance</span><Wallet size={17} /></div><div className="metric-value">— <small>USD</small></div><div className="metric-foot"><span className="metric-muted">Connect account to view balance</span></div></article>
            <article className="metric-card"><div className="metric-top"><span>Today's profit / loss</span><Activity size={17} /></div><div className="metric-value">— <small>USD</small></div><div className="metric-foot"><span className="metric-muted">No trading activity yet</span></div></article>
            <article className="metric-card"><div className="metric-top"><span>Active strategies</span><Blocks size={17} /></div><div className="metric-value">0 <small>running</small></div><div className="metric-foot"><span className="metric-muted">Your strategies will appear here</span></div></article>
            <article className="metric-card"><div className="metric-top"><span>Risk status</span><ShieldCheck size={17} /></div><div className="metric-value risk-value"><span className="risk-dot" /> Protected</div><div className="metric-foot"><span className="metric-muted">Execution is disabled by default</span></div></article>
          </section>

          <section className="content-grid">
            <article className="panel strategy-panel">
              <div className="panel-heading"><div><div className="panel-kicker">AUTOMATION</div><h2>Strategy workspace</h2><p>Build, test, and refine your trading logic.</p></div><button className="more-button" aria-label="More strategy options"><MoreHorizontal size={19} /></button></div>
              <div className="builder-empty"><div className="builder-art"><div className="art-node node-trigger"><Zap size={17} /><span>WHEN</span></div><div className="art-line" /><div className="art-node node-condition"><Gauge size={17} /><span>IF</span></div><div className="art-line" /><div className="art-node node-action"><Play size={16} /><span>THEN</span></div></div><h3>Your next strategy starts here</h3><p>Connect visual blocks to create rules that match your trading plan.</p><button className="primary-button" onClick={() => selectNav("Strategy builder")}><Blocks size={16} /> Open strategy builder</button></div>
              <div className="panel-footer"><span><span className="tiny-green-dot" /> Visual builder</span><span>Blockly integration planned</span></div>
            </article>

            <article className="panel market-panel">
              <div className="panel-heading"><div><div className="panel-kicker">LIVE FEED</div><h2>Market watch</h2><p>Keep an eye on your preferred markets.</p></div><span className="feed-badge"><span /> WAITING</span></div>
              <div className="market-empty"><div className="market-icon"><LineChart size={22} /></div><strong>Waiting for market connection</strong><span>Connect Deriv to stream real-time prices.</span></div>
              <div className="market-list"><div className="market-row"><span className="market-symbol">Vol 10</span><span className="market-desc">Volatility 10 Index</span><span className="market-price">—</span><span className="market-change">—</span></div><div className="market-row"><span className="market-symbol">Vol 25</span><span className="market-desc">Volatility 25 Index</span><span className="market-price">—</span><span className="market-change">—</span></div><div className="market-row"><span className="market-symbol">Vol 50</span><span className="market-desc">Volatility 50 Index</span><span className="market-price">—</span><span className="market-change">—</span></div></div>
            </article>
          </section>

          <section className="bottom-grid">
            <article className="panel risk-panel"><div className="panel-heading"><div><div className="panel-kicker">CAPITAL PROTECTION</div><h2>Risk guardrails</h2></div><ShieldCheck size={19} className="green-icon" /></div><div className="guardrail-list"><div><span className="guardrail-icon"><LockKeyhole size={15} /></span><span><strong>Maximum stake</strong><small>Set a per-trade limit</small></span><b>Not set</b></div><div><span className="guardrail-icon"><ArrowDownRight size={15} /></span><span><strong>Daily loss limit</strong><small>Stop after a defined loss</small></span><b>Not set</b></div><div><span className="guardrail-icon"><Gauge size={15} /></span><span><strong>Emergency stop</strong><small>Instantly halt execution</small></span><b className="guardrail-ready">Standby</b></div></div><button className="text-button" onClick={() => selectNav("Risk controls")}>Configure risk controls <ArrowUpRight size={14} /></button></article>
            <article className="panel activity-panel"><div className="panel-heading"><div><div className="panel-kicker">YOUR HISTORY</div><h2>Recent activity</h2></div><button className="text-button" onClick={() => selectNav("Activity")}>View all <ArrowUpRight size={14} /></button></div><div className="activity-empty"><div className="activity-icon"><Activity size={18} /></div><div><strong>Nothing to report yet</strong><span>Your connection and strategy events will show here.</span></div></div></article>
          </section>

          <footer className="page-footer"><span>TRADEPILOT STUDIO <i>•</i> BUILDING WITH DISCIPLINE</span><span><span className="footer-lock"><LockKeyhole size={11} /></span> Demo-first · Risk-aware · User-controlled</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;