import React from 'react';
import { generateOAuthURL } from '@/components/shared';
import './tradepilot-landing.scss';

const TradePilotLanding = () => {
    const signIn = async (registration = false) => {
        try {
            const url = await generateOAuthURL(registration ? 'registration' : undefined);
            if (url) window.location.assign(url);
        } catch (error) {
            console.error('[TradePilot] Could not start account connection:', error);
        }
    };

    return (
        <div className='tp-landing'>
            <header className='tp-landing__header'>
                <a className='tp-landing__brand' href='/' aria-label='TradePilot Studio home'>
                    <span className='tp-landing__logo'>T<span>◆</span></span>
                    <span><strong>TRADEPILOT</strong><small>STUDIO</small></span>
                </a>
                <nav aria-label='Main navigation'>
                    <a href='#platform'>Platform</a><a href='#how-it-works'>How it works</a><a href='#spotlights'>Spotlights</a>
                </nav>
                <div className='tp-landing__actions'>
                    <button className='tp-landing__login' onClick={() => signIn(false)}>Log in</button>
                    <button className='tp-landing__signup' onClick={() => signIn(true)}>Create account <span>↗</span></button>
                </div>
            </header>

            <main>
                <section className='tp-hero'>
                    <div className='tp-hero__copy'>
                        <div className='tp-eyebrow'><i /> YOUR MARKETS. YOUR STRATEGY. YOUR CONTROL.</div>
                        <h1>Make every market move <em>more intentional.</em></h1>
                        <p className='tp-hero__lead'>Meet a smarter workspace for building trading strategies, exploring market data and managing your trading activity — all in one place.</p>
                        <div className='tp-hero__buttons'>
                            <button className='tp-landing__signup tp-landing__signup--large' onClick={() => signIn(true)}>Get started <span>→</span></button>
                            <a className='tp-hero__secondary' href='#platform'>Explore the platform <span>↓</span></a>
                        </div>
                        <div className='tp-hero__trust'><span>◆</span> Independent trading technology <b>·</b> You stay in control</div>
                    </div>
                    <div className='tp-hero__visual' aria-label='Abstract TradePilot trading dashboard illustration'>
                        <div className='tp-orbit tp-orbit--one' /><div className='tp-orbit tp-orbit--two' />
                        <div className='tp-hero__glass'>
                            <div className='tp-hero__glass-head'><span><i /> MARKET OVERVIEW</span><b>LIVE WORKSPACE</b></div>
                            <div className='tp-hero__chart-label'>Strategy performance <small>Illustrative interface</small></div>
                            <div className='tp-hero__chart'>
                                <svg viewBox='0 0 520 220' role='img' aria-label='Illustrative market chart'><defs><linearGradient id='tpArea' x1='0' x2='0' y1='0' y2='1'><stop offset='0' stopColor='#d8b56b' stopOpacity='.32'/><stop offset='1' stopColor='#d8b56b' stopOpacity='0'/></linearGradient></defs><path d='M0 176 C35 160 45 180 75 142 S120 154 145 120 S185 135 220 98 S255 119 290 82 S330 108 360 70 S405 91 430 45 S480 58 520 18 L520 220 L0 220Z' fill='url(#tpArea)'/><path d='M0 176 C35 160 45 180 75 142 S120 154 145 120 S185 135 220 98 S255 119 290 82 S330 108 360 70 S405 91 430 45 S480 58 520 18' fill='none' stroke='#e4c27a' strokeWidth='4' strokeLinecap='round'/><path d='M0 205H520 M0 150H520 M0 95H520 M0 40H520' stroke='#ffffff' strokeOpacity='.08' strokeDasharray='4 8'/></svg>
                            </div>
                            <div className='tp-hero__stats'><div><small>TOOLS</small><strong>Strategy builder</strong></div><div><small>INSIGHTS</small><strong>Market analysis</strong></div><div><small>CONTROL</small><strong>Risk settings</strong></div></div>
                        </div>
                        <div className='tp-float-card'><span>✦</span><div><strong>Built around your decisions</strong><small>Research · Plan · Review</small></div></div>
                    </div>
                </section>

                <section className='tp-proof-strip'><span>DESIGNED FOR CLEARER DECISIONS</span><b>Strategy tools</b><i>◆</i><b>Market insights</b><i>◆</i><b>Risk controls</b><i>◆</i><b>Trade journal</b></section>

                <section className='tp-section' id='platform'>
                    <div className='tp-section__intro'><span className='tp-section__kicker'>THE TRADEPILOT WORKSPACE</span><h2>Everything you need to work with a plan.</h2><p>Move from idea to analysis to review with tools designed to keep your process organised.</p></div>
                    <div className='tp-feature-grid'>
                        <article className='tp-feature'><span className='tp-feature__icon'>⌘</span><h3>Build your strategy</h3><p>Create and customise rule-based strategies with an intuitive visual bot builder.</p><small>01 / CREATE</small></article>
                        <article className='tp-feature'><span className='tp-feature__icon'>⌁</span><h3>Explore market data</h3><p>View supported market charts and use analytical tools to study price and digit behaviour.</p><small>02 / ANALYSE</small></article>
                        <article className='tp-feature'><span className='tp-feature__icon'>◈</span><h3>Keep risk in view</h3><p>Configure stake, limits and stop conditions before you choose to execute a strategy.</p><small>03 / MANAGE</small></article>
                        <article className='tp-feature'><span className='tp-feature__icon'>▤</span><h3>Review every session</h3><p>Keep your activity and outcomes organised so you can learn from your decisions.</p><small>04 / IMPROVE</small></article>
                    </div>
                </section>

                <section className='tp-how' id='how-it-works'>
                    <div><span className='tp-section__kicker'>A SIMPLE, CLEAR WORKFLOW</span><h2>From first idea to informed action.</h2><p>TradePilot helps you organise the process. You decide whether and when to connect an account or place a trade.</p><button className='tp-landing__signup' onClick={() => signIn(false)}>Explore TradePilot <span>→</span></button></div>
                    <ol><li><b>01</b><div><strong>Create your workspace</strong><p>Set up your access and explore the tools.</p></div></li><li><b>02</b><div><strong>Connect a supported account</strong><p>Deriv is an optional third-party broker connection for supported trading features.</p></div></li><li><b>03</b><div><strong>Configure, review and decide</strong><p>Check your settings and understand the risks before execution.</p></div></li></ol>
                </section>

                <section className='tp-spotlights' id='spotlights'>
                    <div className='tp-section__intro'><span className='tp-section__kicker'>COMMUNITY & DISCOVERY</span><h2>Explore beyond the workspace.</h2><p>Promotional and travel spotlights are separate from TradePilot trading tools.</p></div>
                    <div className='tp-ad-grid'>
                        <a className='tp-ad tp-ad--green' href='https://www.safaricom.co.ke/' target='_blank' rel='noreferrer'><span className='tp-ad__tag'>PROMOTIONAL SPOTLIGHT · EXTERNAL BRAND</span><strong className='tp-ad__brand'>Safaricom</strong><h3>Stay connected to what matters.</h3><p>Explore Safaricom's official mobile and connectivity services.</p><b>Visit Safaricom ↗</b><small>Not an official TradePilot partnership or endorsement.</small></a>
                        <a className='tp-ad tp-ad--red' href='https://www.airtelkenya.com/' target='_blank' rel='noreferrer'><span className='tp-ad__tag'>PROMOTIONAL SPOTLIGHT · EXTERNAL BRAND</span><strong className='tp-ad__brand'>airtel</strong><h3>Discover more ways to connect.</h3><p>Explore Airtel Kenya's official products and services.</p><b>Visit Airtel Kenya ↗</b><small>Not an official TradePilot partnership or endorsement.</small></a>
                        <a className='tp-ad tp-ad--mountain' href='https://www.tanzaniatourism.go.tz/' target='_blank' rel='noreferrer'><span className='tp-ad__tag'>TRAVEL INSPIRATION · EXTERNAL SITE</span><div className='tp-mountain-art'><span className='tp-mountain-art__sun' /><span className='tp-mountain-art__peak' /><span className='tp-mountain-art__ridge' /></div><h3>Find your next great adventure.</h3><p>Discover Tanzania and the iconic Mount Kilimanjaro.</p><b>Explore Tanzania ↗</b><small>Travel inspiration. TradePilot does not sell or book tours.</small></a>
                    </div>
                </section>

                <section className='tp-final-cta'><span>YOUR NEXT STEP STARTS HERE</span><h2>Bring your process into focus.</h2><p>Explore the tools, build your approach and stay in control of your decisions.</p><button className='tp-landing__signup tp-landing__signup--large' onClick={() => signIn(true)}>Join TradePilot Studio <span>→</span></button></section>
            </main>
            <footer className='tp-landing__footer'><a className='tp-landing__brand' href='/'><span className='tp-landing__logo'>T<span>◆</span></span><span><strong>TRADEPILOT</strong><small>STUDIO</small></span></a><p>Independent trading technology. Deriv is a third-party broker connection and is not the owner or operator of TradePilot Studio.</p><small>Trading involves risk. No strategy or tool guarantees profit. © {new Date().getFullYear()} TradePilot Studio.</small></footer>
        </div>
    );
};

export default TradePilotLanding;
