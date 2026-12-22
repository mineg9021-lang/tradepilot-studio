import { useState } from "react";
import {
  Activity, BarChart3, ChevronDown, CircleHelp, Clock3, CloudUpload,
  Code2, Copy, FilePlus2, FolderOpen, LayoutDashboard, Menu, Play,
  Puzzle, RefreshCw, Save, Settings, SlidersHorizontal, Undo2, Redo2,
  ZoomIn, ZoomOut, X, Zap
} from "lucide-react";

type Tab = "Dashboard" | "Bot Builder" | "Charts";

function App() {
  const [tab, setTab] = useState<Tab>("Dashboard");
  const [botName, setBotName] = useState("Untitled Bot");
  const [market, setMarket] = useState("Volatility 100 (1s) Index");
  const [tradeType, setTradeType] = useState("Digits");
  const [contract, setContract] = useState("Both");
  const [duration, setDuration] = useState("Ticks");
  const [stake, setStake] = useState("1");
  const [purchase, setPurchase] = useState("Even");
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [quick, setQuick] = useState(false);

  const openBuilder = (preset = false) => {
    setTab("Bot Builder");
    setQuick(preset);
    setSaved(false);
    setNotice(preset ? "Quick strategy template loaded as an editable draft." : "");
  };

  const saveDraft = () => {
    setSaved(true);
    setNotice("Draft saved in this browser session only. Cloud saving is not connected yet.");
  };

  const tabs: { label: Tab; icon: typeof LayoutDashboard }[] = [
    { label: "Dashboard", icon: LayoutDashboard },
    { label: "Bot Builder", icon: Puzzle },
    { label: "Charts", icon: BarChart3 }
  ];

  return (
    <div className="winner-app">
      <header className="site-header">
        <button className="hamburger" aria-label="Open menu" onClick={() => setNotice("Navigation menu")}>☰</button>
        <button className="site-logo" onClick={() => setTab("Dashboard")} aria-label="TradePilot home">T</button>
        <div className="header-spacer" />
        <button className="header-link" onClick={() => setNotice("Account sign-in will be enabled when authentication is implemented.")}>Log in</button>
        <button className="signup-button" onClick={() => setNotice("Account registration is not connected yet.")}>Sign up</button>
      </header>

      <nav className="tab-bar" aria-label="Main navigation">
        {tabs.map(({ label, icon: Icon }) => (
          <button key={label} className={tab === label ? "tab active" : "tab"} onClick={() => setTab(label)}>
            <Icon size={22} strokeWidth={1.8} /><span>{label}</span>
          </button>
        ))}
      </nav>

      {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16}/></button></div>}

      {tab === "Dashboard" && (
        <main className="dashboard-page">
          <p className="intro-copy">Import a bot from your computer, build it from scratch,<br className="desktop-break"/> or start with a quick strategy.</p>
          <div className="start-options">
            <button className="start-option" onClick={() => setNotice("Local bot import will be available in a later build.")}>
              <span className="option-art phone-art">▯</span><span>Local</span>
            </button>
            <button className="start-option" onClick={() => openBuilder()}>
              <span className="option-art puzzle-art"><Puzzle size={44}/></span><span>Bot Builder</span>
            </button>
            <button className="start-option" onClick={() => openBuilder(true)}>
              <span className="option-art quick-art"><Puzzle size={44}/></span><span>Quick<br/>strategy</span>
            </button>
          </div>
          <section className="bots-section">
            <h2>Your bots:</h2>
            <div className="bots-table">
              <div className="bots-head"><span>Bot name</span><span>Last modified</span><span>Status</span><span /></div>
              <div className="bots-empty">No saved bots yet. Start with Bot Builder or Quick strategy.</div>
            </div>
          </section>
        </main>
      )}

      {tab === "Bot Builder" && (
        <main className="builder-page">
          <div className="builder-toolbar">
            <button className="quick-button" onClick={() => openBuilder(true)}><Zap size={19}/> Quick strategy</button>
            <div className="bot-title"><input aria-label="Bot name" value={botName} onChange={e => {setBotName(e.target.value); setSaved(false);}} /></div>
            <button className="tool-action" onClick={saveDraft} aria-label="Save draft" title="Save draft"><Save size={20}/></button>
          </div>
          <div className="builder-workspace">
            <aside className="tool-rail" aria-label="Builder tools">
              {[RefreshCw, FolderOpen, Save, SlidersHorizontal, Undo2, Redo2, ZoomIn, ZoomOut].map((Icon, i) => (
                <button key={i} onClick={() => setNotice(["Workspace refreshed.","Open a local bot file is not available yet.","Draft saved in this browser session only.","Block settings are shown in the workspace.","Nothing to undo.","Nothing to redo.","Zoom in is not enabled in this version.","Zoom out is not enabled in this version."][i])} aria-label={["Refresh","Open","Save","Settings","Undo","Redo","Zoom in","Zoom out"][i]}><Icon size={23}/></button>
              ))}
            </aside>
            <section className="blocks-canvas">
              <div className="block-section">
                <div className="block-heading"><FilePlus2 size={18}/> <span>1. Trade parameters</span></div>
                <div className="block-content">
                  <div className="block-row wrap-row">
                    <span>Market:</span><select value={market} onChange={e => {setMarket(e.target.value);setSaved(false);}}><option>Volatility 100 (1s) Index</option><option>Volatility 10 Index</option><option>Volatility 25 Index</option><option>Volatility 50 Index</option><option>Volatility 75 Index</option><option>Volatility 100 Index</option><option>Step Index</option><option>Crash 300 Index</option><option>Boom 300 Index</option></select>
                  </div>
                  <div className="block-row"><span>Trade Type:</span><select value={tradeType} onChange={e => setTradeType(e.target.value)}><option>Digits</option><option>Up/Down</option></select><span className="greater-than">›</span><select><option>Even/Odd</option><option>Over/Under</option><option>Matches/Differs</option></select></div>
                  <div className="block-row"><span>Contract Type:</span><select value={contract} onChange={e => setContract(e.target.value)}><option>Both</option><option>Call</option><option>Put</option></select></div>
                  <div className="block-row"><span>Default Candle Interval</span><select><option>1 minute</option><option>5 minutes</option><option>15 minutes</option><option>1 hour</option></select></div>
                  <label className="block-row check-row"><span>Restart buy/sell on error</span><input type="checkbox"/></label>
                  <label className="block-row check-row"><span>Restart last trade on error</span><input type="checkbox" defaultChecked/></label>
                  <div className="block-subheading">Run once at start:</div>
                  <div className="empty-slot" />
                  <div className="block-subheading">Trade options:</div>
                  <div className="block-row trade-row"><span>Duration:</span><select value={duration} onChange={e => setDuration(e.target.value)}><option>Ticks</option><option>Minutes</option><option>Hours</option></select><input aria-label="Duration value" type="number" min="1" defaultValue="1"/><span>Stake:</span><input aria-label="Stake" type="number" min="0.35" step="0.01" value={stake} onChange={e => setStake(e.target.value)}/></div>
                </div>
              </div>
              <div className="block-section purchase-section">
                <div className="block-heading"><span className="basket-icon">♧</span><span>2. Purchase conditions</span></div>
                <div className="block-content">
                  <div className="block-row"><span>Purchase</span><select value={purchase} onChange={e => setPurchase(e.target.value)}><option>Even</option><option>Odd</option><option>Over</option><option>Under</option></select></div>
                </div>
              </div>
              <div className="workspace-footnote">Strategy blocks are an editable interface draft. They are not connected to a trading engine.</div>
            </section>
          </div>
        </main>
      )}

      {tab === "Charts" && (
        <main className="charts-page">
          <h1>Charts</h1>
          <p>Market charts will appear here when the Deriv market data connection is implemented.</p>
          <div className="chart-placeholder"><BarChart3 size={38}/><strong>No live market feed</strong><span>Connect and subscribe to a market feed in a future integration step.</span></div>
        </main>
      )}

      <footer className="run-dock">
        <button className="run-button" disabled><Play size={24} fill="currentColor"/> Run</button>
        <div className="run-status"><strong>Bot is not running</strong><div className="status-track"><span/></div></div>
        <span className="dock-message">{saved ? "Draft saved locally" : "Execution is not connected"}</span>
      </footer>
    </div>
  );
}

export default App;
