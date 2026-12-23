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
    const { dashboard, app, run_panel, toolbar, quick_strategy, blockly_store, journal } = useStore();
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
        let lastUnderSevenJournalUpdate = 0;
        let underSevenWaitingTimer: number | undefined;
        const updateUnderSevenStatus = (message: string) => {
            const now = Date.now();
            if (now - lastUnderSevenJournalUpdate < 4000) return;
            lastUnderSevenJournalUpdate = now;
            journal.upsertTradePilotAnalysisMessage(message);
        };
        const getActivePremiumBot = () => {
            try { return JSON.parse(window.localStorage.getItem('tradepilot.activePremiumBot') || 'null'); }
            catch { return null; }
        };
        const startUnderSevenWaitingTimer = () => {
            if (getActivePremiumBot()?.id !== 'loss-under-seven') return;
            if (underSevenWaitingTimer) window.clearTimeout(underSevenWaitingTimer);
            lastUnderSevenJournalUpdate = 0;
            updateUnderSevenStatus('Under 7: connecting to the live R_100 feed. Waiting for a fresh tick before evaluating the last-digit-9 purchase condition.');
            underSevenWaitingTimer = window.setTimeout(() => {
                if (!disposed) {
                    lastUnderSevenJournalUpdate = 0;
                    updateUnderSevenStatus('Under 7: no live R_100 tick has arrived yet. Check the Deriv connection; no trade will be submitted without a fresh qualifying digit.');
                }
            }, 12000);
        };
        const handlePremiumBotSelected = () => startUnderSevenWaitingTimer();
        window.addEventListener('tradepilot:premium-bot-selected', handlePremiumBotSelected);
        startUnderSevenWaitingTimer();
        const subscription = connectionStatus$.subscribe(status => {
            if (status === CONNECTION_STATUS.OPENED && !startInFlight) {
                startInFlight = true;
                void sniperDigitFetchingEngine
                    .start('R_100', signal => {
                        if (disposed || getActivePremiumBot()?.id !== 'loss-under-seven') return;
                        if (underSevenWaitingTimer) window.clearTimeout(underSevenWaitingTimer);
                        const lastDigit = signal.lastDigits[signal.lastDigits.length - 1];
                        const message = lastDigit === 9
                            ? `Under 7: latest R_100 digit is 9. The XML purchase condition is satisfied; waiting for Deriv's purchase/settlement events.`
                            : `Under 7: monitoring live R_100 ticks (${signal.tickCount} received). Latest digit: ${lastDigit ?? '—'}. Waiting for digit 9; no trade is submitted yet.`;
                        updateUnderSevenStatus(message);
                    })
                    .catch(error => {
                        if (!disposed) console.warn('[TradePilot] Live digit signal feed unavailable:', error);
                    })
                    .finally(() => {
                        startInFlight = false;
                    });
            } else if (status === CONNECTION_STATUS.CLOSED) {
                void sniperDigitFetchingEngine.stop();
            }
        });
        return () => {
            disposed = true;
            if (underSevenWaitingTimer) window.clearTimeout(underSevenWaitingTimer);
            window.removeEventListener('tradepilot:premium-bot-selected', handlePremiumBotSelected);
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
