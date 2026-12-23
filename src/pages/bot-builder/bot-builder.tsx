// @ts-nocheck — vendored bot code with known upstream type gaps; see AGENTS.md
import React from 'react';
import classNames from 'classnames';
import { observer } from 'mobx-react-lite';
import { botNotification } from '@/components/bot-notification/bot-notification';
import { notification_message } from '@/components/bot-notification/bot-notification-utils';
import { useStore } from '@/hooks/useStore';
import { CONNECTION_STATUS, connectionStatus$ } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { sniperDigitFetchingEngine } from '@/services/sniper-digit-fetching-engine';
import { localize } from '@deriv-com/translations';
import { useDevice } from '@deriv-com/ui';
import { TBlocklyEvents } from 'Types';
import LoadModal from '../../components/load-modal';
import SaveModal from '../dashboard/bot-list/save-modal';
import BotBuilderTourHandler from '../tutorials/dbot-tours/bot-builder-tour';
import QuickStrategy1 from './quick-strategy';
import WorkspaceWrapper from './workspace-wrapper';

const BotBuilder = observer(() => {
    const { dashboard, app, run_panel, toolbar, quick_strategy, blockly_store } = useStore();
    const { active_tab, active_tour, is_preview_on_popup } = dashboard;
    const { is_open } = quick_strategy;
    const { is_running } = run_panel;
    const { is_loading } = blockly_store;
    const is_blockly_listener_registered = React.useRef(false);
    const is_blockly_delete_listener_registered = React.useRef(false);
    const { isDesktop } = useDevice();
    const { onMount, onUnmount } = app;
    const el_ref = React.useRef<HTMLInputElement | null>(null);

    // TODO: fix
    // const isMounted = useIsMounted();
    // const { data: remote_config_data } = useRemoteConfig(isMounted());
    let deleted_block_id: null | string = null;

    React.useEffect(() => {
        onMount();
        return () => onUnmount();
    }, [onMount, onUnmount]);

    // Keep the real R_100 tick feed alive while Bot Builder is mounted.
    // Digit Over 2's Blockly purchase gate reads this live signal at runtime.
    React.useEffect(() => {
        let disposed = false;
        let startInFlight = false;
        const subscription = connectionStatus$.subscribe(status => {
            if (status === CONNECTION_STATUS.OPENED && !startInFlight) {
                startInFlight = true;
                void sniperDigitFetchingEngine
                    .start('R_100', signal => {
                        let activeBot: any = null;
                        try {
                            activeBot = JSON.parse(window.localStorage.getItem('tradepilot.activePremiumBot') || 'null');
                        } catch {
                            activeBot = null;
                        }
                        if (activeBot?.id !== 'loss-under-seven') return;
                        const latestDigit = signal.lastDigits[signal.lastDigits.length - 1];
                        const count = signal.analysis.total;
                        const status = latestDigit === undefined
                            ? `Under 7 live feed connected; collecting tick digits (${count}/1,000).`
                            : `Under 7 live analysis active — latest digit ${latestDigit}; ${latestDigit === 9 ? 'digit-9 entry condition is met; checking the XML purchase step.' : 'waiting for digit 9 before submitting Under 7.'} Tick window: ${count}/1,000.`;
                        run_panel.root_store.journal.updateTradePilotAnalysis(status);
                    })
                    .catch(error => {
                        if (!disposed) console.warn('[TradePilot] Live digit signal feed unavailable:', error);
                    })
                    .then(() => {
                        if (!disposed) {
                            let activeBot: any = null;
                            try { activeBot = JSON.parse(window.localStorage.getItem('tradepilot.activePremiumBot') || 'null'); } catch { activeBot = null; }
                            if (activeBot?.id === 'loss-under-seven') {
                                run_panel.root_store.journal.updateTradePilotAnalysis('Under 7 feed subscribed; waiting for the first live R_100 tick. If no tick arrives, check the Deriv connection.');
                            }
                        }
                    })
                    .finally(() => {
                        startInFlight = false;
                    });
            } else if (status === CONNECTION_STATUS.CLOSED) {
                void sniperDigitFetchingEngine.stop();
                let activeBot: any = null;
                try { activeBot = JSON.parse(window.localStorage.getItem('tradepilot.activePremiumBot') || 'null'); } catch { activeBot = null; }
                if (activeBot?.id === 'loss-under-seven') {
                    run_panel.root_store.journal.updateTradePilotAnalysis('Under 7 paused — Deriv connection closed. Reconnect to resume live tick analysis.');
                }
            }
        });
        return () => {
            disposed = true;
            subscription.unsubscribe();
            void sniperDigitFetchingEngine.stop();
        };
    }, []);

    React.useEffect(() => {
        const workspace = window.Blockly?.derivWorkspace;
        if (workspace && is_running && !is_blockly_listener_registered.current) {
            is_blockly_listener_registered.current = true;
            workspace.addChangeListener(handleBlockChangeOnBotRun);
        } else {
            removeBlockChangeListener();
        }

        return () => {
            if (workspace && is_blockly_listener_registered.current) {
                removeBlockChangeListener();
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [is_running]);

    const handleBlockChangeOnBotRun = (e: Event) => {
        const { is_reset_button_clicked } = toolbar;
        if (e.type !== 'selected' && !is_reset_button_clicked) {
            botNotification(notification_message().workspace_change);
            removeBlockChangeListener();
        } else if (is_reset_button_clicked) {
            removeBlockChangeListener();
        }
    };

    const removeBlockChangeListener = () => {
        is_blockly_listener_registered.current = false;
        window.Blockly?.derivWorkspace?.removeChangeListener(handleBlockChangeOnBotRun);
    };
    React.useEffect(() => {
        const workspace = window.Blockly?.derivWorkspace;
        if (workspace && !is_blockly_delete_listener_registered.current) {
            is_blockly_delete_listener_registered.current = true;
            workspace.addChangeListener(handleBlockDelete);
        }

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [is_loading]);

    const handleBlockDelete = (e: TBlocklyEvents) => {
        const { is_reset_button_clicked, setResetButtonState } = toolbar;
        if (e.type === 'undo') {
            deleted_block_id = null;
            return;
        }
        if (e.type === 'delete' && !is_reset_button_clicked) {
            deleted_block_id = e.blockId;
        }
        if (e.type === 'selected' && deleted_block_id === e.oldElementId) {
            handleBlockDeleteNotification();
            deleted_block_id = null;
        }
        if (
            e.type === 'change' &&
            e.name === 'AMOUNT_LIMITS' &&
            e.newValue === '(min: 0.35 - max: 50000)' &&
            is_reset_button_clicked
        ) {
            setResetButtonState(false);
        }
    };

    const handleBlockDeleteNotification = () => {
        botNotification(notification_message().block_delete, {
            label: localize('Undo'),
            onClick: closeToast => {
                window.Blockly.derivWorkspace.undo();
                closeToast?.();
            },
        });
    };

    return (
        <>
            <div
                className={classNames('bot-builder', {
                    'bot-builder--active': active_tab === 1 && !is_preview_on_popup,
                    'bot-builder--inactive': is_preview_on_popup,
                    'bot-builder--tour-active': active_tour,
                })}
            >
                <div id='scratch_div' ref={el_ref}>
                    <WorkspaceWrapper />
                </div>
            </div>
            {active_tab === 1 && <BotBuilderTourHandler is_mobile={!isDesktop} />}
            {/* removed this outside from toolbar becuase it needs to loaded seperately without dependency */}
            <LoadModal />
            <SaveModal />
            {is_open && <QuickStrategy1 />}
        </>
    );
});

export default BotBuilder;
