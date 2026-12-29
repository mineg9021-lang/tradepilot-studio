import React, { lazy, Suspense, useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { ToastContainer } from 'react-toastify';
import AuthLoadingWrapper from '@/components/auth-loading-wrapper';
import { botNotification } from '@/components/bot-notification/bot-notification';
import useLiveChat from '@/components/chat/useLiveChat';
import ChunkLoader from '@/components/loader/chunk-loader';
import { getUrlBase } from '@/components/shared';
import TransactionDetailsModal from '@/components/transaction-details';
import { api_base, ApiHelpers, ServerTime } from '@/external/bot-skeleton';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { useApiBase } from '@/hooks/useApiBase';
import useDevMode from '@/hooks/useDevMode';
import { useStore } from '@/hooks/useStore';
import useThemeSwitcher from '@/hooks/useThemeSwitcher';
import { isPreviewMode } from '@/utils/is-preview-mode';
import { ThemeProvider } from '@deriv-com/quill-ui';
import { setSmartChartsPublicPath } from '@deriv-com/smartcharts-champion';
import { localize } from '@deriv-com/translations';
import Audio from '../components/audio';
import BlocklyLoading from '../components/blockly-loading';
import BotStopped from '../components/bot-stopped';
import BotBuilder from '../pages/bot-builder';
import Main from '../pages/main';
import TradePilotShell from '../components/tradepilot-shell';
import TradePilotLanding from '../components/tradepilot-landing';
import './app.scss';
import '../components/bot-notification/bot-notification.scss';

// App Builder live-preview branding listener. Mounted only in the preview deployment
// (NEXT_PUBLIC_APP_BUILD === 'true'); the inline check is constant-folded by rsbuild so
// the import — and all of src/preview/ — is dead-code-eliminated from standalone partner
// builds (where the BFF strips src/preview/ entirely).
const PreviewBranding =
    process.env.NEXT_PUBLIC_APP_BUILD === 'true' ? lazy(() => import('../preview/preview-branding')) : null;

const AppContent = observer(() => {
    const [is_api_initialized, setIsApiInitialized] = React.useState(false);
    const [is_loading, setIsLoading] = React.useState(false);
    const [startupWarning, setStartupWarning] = React.useState('');

    const store = useStore();
    const { app, transactions, common, client } = store;
    const { is_dark_mode_on } = useThemeSwitcher();

    const { recovered_transactions, recoverPendingContracts } = transactions;
    const is_subscribed_to_msg_listener = React.useRef(false);
    const msg_listener = React.useRef(null);
    const { connectionStatus } = useApiBase();

    // Initialize dev mode keyboard shortcuts
    useDevMode();

    // Warn (once) when the OAuth app id isn't configured, so a developer running
    // locally understands why Log in / Sign up are disabled. Skipped inside the
    // App Builder static preview, which intentionally runs without env vars.
    useEffect(() => {
        if (isPreviewMode()) return;
        if (!process.env.NEXT_PUBLIC_DERIV_APP_ID) {
            botNotification(localize('Waiting for environment variables to be set…'), undefined, { type: 'warning' });
        }
    }, []);

    const livechat_client_information = {
        is_client_store_initialized: client?.is_logged_in ? true : !!client,
        is_logged_in: client?.is_logged_in,
        loginid: client?.loginid,
        currency: client?.currency,
        residence: client?.residence,
        email: '',
        first_name: '',
        last_name: '',
    };

    useLiveChat(livechat_client_information);

    // NOTE: Disabled Intercom until further notice
    // const token = V2GetActiveToken() ?? null;
    // useIntercom(token);

    useEffect(() => {
        if (connectionStatus === CONNECTION_STATUS.OPENED) {
            setIsApiInitialized(true);
            setStartupWarning('');
            common.setSocketOpened(true);
        } else {
            common.setSocketOpened(false);
        }
    }, [common, connectionStatus]);

    // Never leave the whole workspace behind a spinner when Deriv's WebSocket
    // is unavailable. Open the UI in a read-only/offline state and let the
    // normal connection lifecycle recover when the socket becomes available.
    useEffect(() => {
        if (connectionStatus === CONNECTION_STATUS.OPENED) return;
        const timeoutId = setTimeout(() => {
            setStartupWarning('Deriv connection is taking longer than expected. The workspace is opening without live market data; reconnect to enable trading.');
            setIsApiInitialized(true);
        }, 8000);
        return () => clearTimeout(timeoutId);
    }, [connectionStatus]);

    const { current_language } = common;
    const html = document.documentElement;
    React.useEffect(() => {
        html?.setAttribute('lang', current_language.toLowerCase());
        html?.setAttribute('dir', current_language.toLowerCase() === 'ar' ? 'rtl' : 'ltr');
    }, [current_language, html]);

    const handleMessage = React.useCallback(
        ({ data }) => {
            if (data?.msg_type === 'proposal_open_contract' && !data?.error) {
                const { proposal_open_contract } = data;
                if (
                    proposal_open_contract?.status !== 'open' &&
                    !recovered_transactions?.includes(proposal_open_contract?.contract_id)
                ) {
                    recoverPendingContracts(proposal_open_contract);
                }
            }
        },
        [recovered_transactions, recoverPendingContracts]
    );

    React.useEffect(() => {
        setSmartChartsPublicPath(getUrlBase('/js/smartcharts/'));
    }, []);

    React.useEffect(() => {
        // Check if api is initialized and then subscribe to the api messages
        // Also we should only subscribe to the messages once user is logged in
        // And is not already subscribed to the messages
        if (!is_subscribed_to_msg_listener.current && client.is_logged_in && is_api_initialized && api_base?.api) {
            is_subscribed_to_msg_listener.current = true;
            msg_listener.current = api_base.api.onMessage()?.subscribe(handleMessage);
        }
        return () => {
            if (is_subscribed_to_msg_listener.current && msg_listener.current) {
                is_subscribed_to_msg_listener.current = false;
                msg_listener.current.unsubscribe?.();
            }
        };
    }, [is_api_initialized, client.is_logged_in, client.loginid, handleMessage, connectionStatus]);

    const init = () => {
        ServerTime.init(common);
        app.setDBotEngineStores();
        ApiHelpers.setInstance(app.api_helpers_store);
        import('@/utils/gtm').then(({ default: GTM }) => {
            GTM.init(store);
        });
    };

    React.useEffect(() => {
        if (!is_api_initialized) return;

        let cancelled = false;
        let pollTimer;
        let deadlineTimer;
        let requestStarted = false;

        const finishLoading = (warning = '') => {
            if (cancelled) return;
            if (pollTimer) clearInterval(pollTimer);
            if (deadlineTimer) clearTimeout(deadlineTimer);
            setStartupWarning(warning);
            setIsLoading(false);
        };

        init();

        const retrieveActiveSymbols = async () => {
            const activeSymbols = ApiHelpers?.instance?.active_symbols;
            if (!activeSymbols || requestStarted) return;
            requestStarted = true;

            if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = undefined;
            }

            try {
                await activeSymbols.retrieveActiveSymbols(true);
                finishLoading();
            } catch (error) {
                console.error('[TradePilot] Active market list could not be loaded:', error);
                finishLoading('Live market list is unavailable right now. The workspace is open, but market-dependent features may remain unavailable until Deriv reconnects.');
            }
        };

        // A failed or stalled active-symbol request must not block the dashboard.
        deadlineTimer = setTimeout(() => {
            finishLoading('Live market data did not respond in time. The workspace is open; reconnect to Deriv before placing trades.');
        }, 10000);

        void retrieveActiveSymbols();
        pollTimer = setInterval(() => {
            void retrieveActiveSymbols();
        }, 500);

        return () => {
            cancelled = true;
            if (pollTimer) clearInterval(pollTimer);
            if (deadlineTimer) clearTimeout(deadlineTimer);
        };
    }, [is_api_initialized, connectionStatus]);

    if (common?.error) return null;

    return (
        <React.Fragment>
            {PreviewBranding && (
                <Suspense fallback={null}>
                    <PreviewBranding uiReady={!is_loading} />
                </Suspense>
            )}
            {is_loading ? (
                <ChunkLoader message={localize('Initializing Deriv Bot account...')} />
            ) : (
                <AuthLoadingWrapper>
                    {startupWarning && (
                        <div
                            role='status'
                            aria-live='polite'
                            style={{
                                margin: '1.2rem',
                                padding: '1.2rem 1.6rem',
                                border: '1px solid rgba(245, 185, 66, .45)',
                                borderRadius: '1rem',
                                color: 'var(--text-general)',
                                background: 'rgba(245, 185, 66, .12)',
                                fontSize: '1.3rem',
                            }}
                        >
                            {startupWarning}
                        </div>
                    )}
                    <ThemeProvider theme={is_dark_mode_on ? 'dark' : 'light'}>
                        <BlocklyLoading />
                        <div className='bot-dashboard bot' data-testid='dt_bot_dashboard'>
                            <Audio />
                            <TradePilotShell><Main /></TradePilotShell>
                            <BotBuilder />
                            <BotStopped />
                            <TransactionDetailsModal />
                            <ToastContainer limit={3} draggable={false} />
                        </div>
                    </ThemeProvider>
                </AuthLoadingWrapper>
            )}
        </React.Fragment>
    );
});

export default AppContent;
