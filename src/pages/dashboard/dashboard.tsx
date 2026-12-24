import React from 'react';
import classNames from 'classnames';
import { observer } from 'mobx-react-lite';
import Text from '@/components/shared_ui/text';
import { useStore } from '@/hooks/useStore';
import { localize } from '@deriv-com/translations';
import { useDevice } from '@deriv-com/ui';
import OnboardTourHandler from '../tutorials/dbot-tours/onboarding-tour';
import Announcements from './announcements';
import Cards from './cards';
import InfoPanel from './info-panel';
import { PREMIUM_BOT_XML } from '../premium-bots/premium-bot-xml';

type TMobileIconGuide = {
    handleTabChange: (active_number: number) => void;
};

const DashboardComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client, google_drive } = useStore();
    const { dashboard_strategies } = load_modal;
    const { is_google_drive_configured } = google_drive;
    const { active_tab, active_tour } = dashboard;
    const has_dashboard_strategies = !!dashboard_strategies?.length;
    const { isDesktop, isTablet } = useDevice();
    const [diamondLoading, setDiamondLoading] = React.useState(false);
    const [diamondMessage, setDiamondMessage] = React.useState('');

    const openDiamondXmlBot = async () => {
        if (diamondLoading) return;
        setDiamondLoading(true);
        setDiamondMessage('Preparing the Over 2 XML in Deriv Bot Builder…');
        try {
            await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) {
                throw new Error('Deriv Bot Builder is not ready yet. Please try again.');
            }
            await load_modal.loadPremiumBotStrategy(PREMIUM_BOT_XML['over-two-recovery'], 'Diamond Over 2 XML Bot');
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: 'over-two-recovery', name: 'Diamond Over 2 XML Bot' }));
            dashboard.setActiveTab(1);
            setDiamondMessage('XML loaded into Bot Builder. Review its settings and test on a demo account before running.');
        } catch (error) {
            window.localStorage.removeItem('tradepilot.activePremiumBot');
            setDiamondMessage(error instanceof Error ? error.message : 'Could not load the XML bot.');
        } finally {
            setDiamondLoading(false);
        }
    };

    return (
        <React.Fragment>
            <section className='tp-home-cover' aria-label='TradePilot Studio homepage'>
                <div className='tp-home-cover__copy'>
                    <span className='tp-home-cover__eyebrow'>TRADEPILOT STUDIO · TRADING WORKSPACE</span>
                    <h1>Build smarter.<br /><span>Trade with clarity.</span></h1>
                    <p>Connect your Deriv account, build or import your own XML bot, view live charts and run it from one organised workspace.</p>
                    <div className='tp-home-cover__actions'>
                        <button type='button' onClick={() => handleTabChange(1)}>Open Bot Builder <b>↗</b></button>
                        <button type='button' className='tp-home-cover__secondary' onClick={() => handleTabChange(2)}>View Charts</button>
                    </div>
                    <div className='tp-home-cover__footnote'><i /> Real Deriv API workflow · No simulated order confirmations</div>
                </div>
                <div className='tp-home-cover__emblem' aria-hidden='true'>
                    <span className='tp-home-cover__ring tp-home-cover__ring--outer' />
                    <span className='tp-home-cover__ring tp-home-cover__ring--inner' />
                    <span className='tp-home-cover__core'><b>🛖</b><small>TRADEPILOT</small></span>
                    <i className='tp-home-cover__spark tp-home-cover__spark--a' />
                    <i className='tp-home-cover__spark tp-home-cover__spark--b' /><div className='tp-home-cover__chart' aria-hidden='true'><span/><span/><span/><span/><span/><span/><span/></div>
                </div>
            </section>
            <section className='tp-system-tools' aria-label='System tools'>
                <div className='tp-system-tools__heading'><span>SYSTEM TOOLS</span><h2>Your trading workspace</h2><p>Open a tool to analyse markets, configure strategies or manage your bot.</p></div>
                <div className='tp-system-tools__grid'>
                    <button type='button' className='tp-system-tools__card' onClick={() => handleTabChange(1)}>
                        <span className='tp-system-tools__icon'>▦</span><strong>Bot Builder</strong><small>Build and test your own bots</small><b>OPEN TOOL ↗</b>
                    </button>
                    <button type='button' className='tp-system-tools__card tp-system-tools__card--diamond' onClick={() => void openDiamondXmlBot()} disabled={diamondLoading} aria-label='Open Diamond Over 2 XML bot in Deriv Bot Builder'>
                        <span className='tp-system-tools__diamond' aria-hidden='true'>💎</span><strong>Diamond XML Bot</strong><small>{diamondLoading ? 'Loading XML into Bot Builder…' : 'Open the Over 2 strategy XML'}</small><b>{diamondLoading ? 'PLEASE WAIT…' : 'OPEN XML BOT ↗'}</b>
                    </button>
                    <button type='button' className='tp-system-tools__card' onClick={() => handleTabChange(2)}>
                        <span className='tp-system-tools__icon'>▥</span><strong>Charts</strong><small>Market charts and price movement</small><b>OPEN TOOL ↗</b>
                    </button>
                    <button type='button' className='tp-system-tools__card' onClick={() => handleTabChange(3)}>
                        <span className='tp-system-tools__icon'>▶</span><strong>Tutorials</strong><small>Guides and learning resources</small><b>OPEN TOOL ↗</b>
                    </button>
                </div>
                {diamondMessage && <p className='tp-system-tools__message' role='status' aria-live='polite'>{diamondMessage}</p>}
            </section>
            <div
                className={classNames('tab__dashboard', {
                    'tab__dashboard--tour-active': active_tour,
                })}
            >
                <div className='tab__dashboard__content'>
                    {client.is_logged_in && (
                        <Announcements is_mobile={!isDesktop} is_tablet={isTablet} handleTabChange={handleTabChange} />
                    )}
                    <div className='quick-panel'>
                        <div
                            className={classNames('tab__dashboard__header', {
                                'tab__dashboard__header--listed': isDesktop && has_dashboard_strategies,
                            })}
                        >
                            {!has_dashboard_strategies && (
                                <Text
                                    className='title'
                                    as='h2'
                                    color='prominent'
                                    size={isDesktop ? 'sm' : 's'}
                                    lineHeight='xxl'
                                    weight='bold'
                                >
                                    {localize('Load or build your bot')}
                                </Text>
                            )}
                            <Text
                                as='p'
                                color='prominent'
                                lineHeight='s'
                                size={isDesktop ? 's' : 'xxs'}
                                className={classNames('subtitle', { 'subtitle__has-list': has_dashboard_strategies })}
                            >
                                {is_google_drive_configured
                                    ? localize(
                                          'Import a bot from your computer or Google Drive, build it from scratch, or start with a quick strategy.'
                                      )
                                    : localize(
                                          'Import a bot from your computer, build it from scratch, or start with a quick strategy.'
                                      )}
                            </Text>
                        </div>
                        <Cards has_dashboard_strategies={has_dashboard_strategies} is_mobile={!isDesktop} />
                    </div>
                </div>
            </div>
            <InfoPanel />
            {active_tab === 0 && <OnboardTourHandler is_mobile={!isDesktop} />}
        </React.Fragment>
    );
});

export default DashboardComponent;
