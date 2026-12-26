import React from 'react';
import './dashboard.scss';

type TWorkspaceProps = {
    handleTabChange: (active_number: number) => void;
};

const DashboardComponent = ({ handleTabChange }: TWorkspaceProps) => (
    <main className='tp-workspace' aria-label='TradePilot trading workspace'>
        <header className='tp-workspace__masthead'>
            <div className='tp-workspace__brand'>
                <span className='tp-workspace__brand-mark' aria-hidden='true'>T</span>
                <span>TRADEPILOT <b>STUDIO</b></span>
            </div>
            <span className='tp-workspace__edition'>DERIV TRADING DESK <i /></span>
        </header>

        <section className='tp-workspace__hero'>
            <div className='tp-workspace__hero-copy'>
                <span className='tp-workspace__eyebrow'>ONE WORKSPACE. YOUR STRATEGY.</span>
                <h1>Read the market.<br /><em>Make your next move.</em></h1>
                <p>Live Deriv charts, strategy tools and your bot library — brought together in one focused trading desk.</p>
                <div className='tp-workspace__hero-meta'>
                    <span><i /> MARKET WORKSPACE</span>
                    <span>REAL DERIV CONNECTION</span>
                </div>
            </div>
            <div className='tp-workspace__hero-art' aria-hidden='true'>
                <div className='tp-workspace__orbit tp-workspace__orbit--outer' />
                <div className='tp-workspace__orbit tp-workspace__orbit--inner' />
                <div className='tp-workspace__monogram'>T<span>✦</span></div>
                <div className='tp-workspace__ticker tp-workspace__ticker--one'>VOLATILITY <b>LIVE</b></div>
                <div className='tp-workspace__ticker tp-workspace__ticker--two'>PRECISION / DISCIPLINE</div>
            </div>
        </section>

        <section className='tp-workspace__tools' aria-labelledby='tp-workspace-tools-title'>
            <div className='tp-workspace__section-heading'>
                <div><span>YOUR TOOLKIT</span><h2 id='tp-workspace-tools-title'>Choose your workspace</h2></div>
                <p>Each tool opens inside TradePilot. Charts remains your home base.</p>
            </div>
            <div className='tp-workspace__grid'>
                <button className='tp-workspace__tool tp-workspace__tool--featured' type='button' onClick={() => handleTabChange(1)}>
                    <span className='tp-workspace__tool-icon'>✧</span>
                    <span className='tp-workspace__tool-kicker'>MARKET ANALYSIS</span>
                    <strong>Diamond</strong>
                    <small>Bounded market scan and Over 2 strategy workspace.</small>
                    <b>OPEN DIAMOND <span>↗</span></b>
                </button>
                <button className='tp-workspace__tool' type='button' onClick={() => handleTabChange(2)}>
                    <span className='tp-workspace__tool-icon'>⌘</span>
                    <span className='tp-workspace__tool-kicker'>BUILD</span>
                    <strong>Bot Builder</strong>
                    <small>Create, edit and run your Deriv XML bots.</small>
                    <b>OPEN BUILDER <span>↗</span></b>
                </button>
                <button className='tp-workspace__tool' type='button' onClick={() => handleTabChange(5)}>
                    <span className='tp-workspace__tool-icon'>▤</span>
                    <span className='tp-workspace__tool-kicker'>LIBRARY</span>
                    <strong>Bots &amp; Templates</strong>
                    <small>Browse strategy templates and bot files.</small>
                    <b>OPEN LIBRARY <span>↗</span></b>
                </button>
                <button className='tp-workspace__tool' type='button' onClick={() => handleTabChange(4)}>
                    <span className='tp-workspace__tool-icon'>◉</span>
                    <span className='tp-workspace__tool-kicker'>LEARN</span>
                    <strong>Tutorials</strong>
                    <small>Learn the platform and understand the workflow.</small>
                    <b>OPEN GUIDES <span>↗</span></b>
                </button>
            </div>
        </section>
        <div className='tp-workspace__chart-label'><span>01 / LIVE MARKET</span><b>CHARTS &amp; PRICE ACTION</b></div>
    </main>
);

export default DashboardComponent;
