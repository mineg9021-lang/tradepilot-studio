import React, { useEffect, useState } from 'react';
import './tradepilot-shell.scss';

type Section = 'home' | 'charts' | 'tutorials';

const NAV_ITEMS: { id: Section; label: string; caption: string; target: string; icon: string }[] = [
    { id: 'home', label: 'Overview', caption: 'Bots & strategies', target: 'id-dbot-dashboard', icon: '⌂' },
    { id: 'charts', label: 'Live charts', caption: 'Deriv market feed', target: 'id-charts', icon: '⌁' },
    { id: 'tutorials', label: 'Academy', caption: 'Guides & learning', target: 'id-tutorials', icon: '▤' },
];

const getSection = (): Section => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'chart') return 'charts';
    if (hash === 'tutorial') return 'tutorials';
    return 'home';
};

const TradePilotShell = ({ children }: { children: React.ReactNode }) => {
    const [activeSection, setActiveSection] = useState<Section>(getSection);

    useEffect(() => {
        const syncSection = () => setActiveSection(getSection());
        window.addEventListener('hashchange', syncSection);
        window.addEventListener('popstate', syncSection);
        return () => {
            window.removeEventListener('hashchange', syncSection);
            window.removeEventListener('popstate', syncSection);
        };
    }, []);

    const navigate = (item: (typeof NAV_ITEMS)[number]) => {
        const target = document.getElementById(item.target);
        if (target) {
            target.click();
            setActiveSection(item.id);
        }
    };

    return (
        <div className='tp-platform-shell'>
            <aside className='tp-platform-rail' aria-label='TradePilot navigation'>
                <a className='tp-platform-brand' href='/' aria-label='TradePilot home'>
                    <span className='tp-platform-brand__mark'>TP</span>
                    <span className='tp-platform-brand__copy'><strong>TRADEPILOT</strong><small>TRADING STUDIO</small></span>
                </a>
                <div className='tp-platform-rail__eyebrow'>WORKSPACE</div>
                <nav className='tp-platform-nav'>
                    {NAV_ITEMS.map(item => (
                        <button
                            type='button'
                            key={item.id}
                            className={`tp-platform-nav__item ${activeSection === item.id ? 'is-active' : ''}`}
                            onClick={() => navigate(item)}
                            aria-current={activeSection === item.id ? 'page' : undefined}
                        >
                            <span className='tp-platform-nav__icon' aria-hidden='true'>{item.icon}</span>
                            <span className='tp-platform-nav__text'><strong>{item.label}</strong><small>{item.caption}</small></span>
                            {activeSection === item.id && <span className='tp-platform-nav__active-dot' />}
                        </button>
                    ))}
                </nav>
                <div className='tp-platform-rail__spacer' />
                <div className='tp-platform-connection'>
                    <span className='tp-platform-connection__symbol'>↗</span>
                    <div><strong>Deriv integration</strong><small>Account controls in top bar</small></div>
                </div>
                <div className='tp-platform-rail__foot'>TRADEPILOT STUDIO <span>·</span> PHASE 01</div>
            </aside>
            <main className='tp-platform-main'>
                <div className='tp-platform-mobile-brand'><span className='tp-platform-brand__mark'>TP</span><strong>TRADEPILOT</strong><small>TRADING STUDIO</small></div>
                <div className='tp-platform-main__content'>{children}</div>
            </main>
        </div>
    );
};

export default TradePilotShell;
