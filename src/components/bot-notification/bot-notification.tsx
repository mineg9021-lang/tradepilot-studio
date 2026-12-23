import React from 'react';
import { toast } from 'react-toastify';
import { getNotificationStyle, TAction, TNotificationContent, TNotificationStyle } from './bot-notification-utils';

export const NotificationContent: React.FC<TNotificationContent> = ({ message, primary_action, closeToast }) => {
    React.useEffect(() => {
        const handleToastVisibility = () => {
            if (document.visibilityState === 'hidden') {
                toast.dismiss();
            }
        };

        document.addEventListener('visibilitychange', handleToastVisibility);

        return () => {
            document.removeEventListener('visibilitychange', handleToastVisibility);
        };
    }, []);

    return (
        <div className='notification-content' data-testid='dt_bot_notification'>
            <div>{message}</div>
            {primary_action && (
                <button onClick={() => primary_action.onClick(closeToast)}>{primary_action.label}</button>
            )}
        </div>
    );
};

export const botNotification = (
    message: string,
    primary_action?: TAction,
    custom_style?: Partial<TNotificationStyle>
) => {
    const defaults = getNotificationStyle();
    return toast(
        ({ closeToast }) => (
            <NotificationContent message={message} primary_action={primary_action} closeToast={closeToast} />
        ),
        {
            type: custom_style?.type ?? defaults.type,
            position: custom_style?.position ?? defaults.position,
            autoClose: custom_style?.autoClose ?? defaults.autoClose,
            hideProgressBar: custom_style?.hideProgressBar ?? defaults.hideProgressBar,
            closeOnClick: custom_style?.closeOnClick ?? defaults.closeOnClick,
            pauseOnHover: custom_style?.pauseOnHover ?? defaults.pauseOnHover,
            pauseOnFocusLoss: custom_style?.pauseOnFocusLoss ?? defaults.pauseOnFocusLoss,
            closeButton: custom_style?.closeButton ?? defaults.closeButton,
            className: custom_style?.className ?? defaults.className,
        }
    );
};

type ProfitTargetCelebrationDetails = {
    profit: number;
    target: number;
    currency: string;
    market: string;
    contractType: string;
};

const PROFIT_TARGET_TOAST_ID = 'tradepilot-profit-target-celebration';

export const dismissProfitTargetCelebration = () => toast.dismiss(PROFIT_TARGET_TOAST_ID);

export const profitTargetCelebration = ({ profit, target, currency, market, contractType }: ProfitTargetCelebrationDetails) => {
    // A session-complete celebration is valid only for a positive configured target that
    // has actually been reached. A stable toast ID prevents duplicate overlays.
    if (!Number.isFinite(profit) || !Number.isFinite(target) || target <= 0 || profit < target) return null;
    if (toast.isActive(PROFIT_TARGET_TOAST_ID)) return PROFIT_TARGET_TOAST_ID;
    return toast(
        ({ closeToast }) => (
            <section className='profit-target-celebration' role='dialog' aria-modal='true' aria-labelledby='profit-target-title'>
                <div className='profit-target-celebration__bubbles' aria-hidden='true'>
                    {Array.from({ length: 12 }, (_, index) => <span key={index} />)}
                </div>
                <div className='profit-target-celebration__icon' aria-hidden='true'>✦</div>
                <p className='profit-target-celebration__eyebrow'>TRADEPILOT STUDIO · SESSION COMPLETE</p>
                <h2 id='profit-target-title'>Congratulations 🎊</h2>
                <p className='profit-target-celebration__headline'>Target profit reached!</p>
                <div className='profit-target-celebration__profit'>
                    <span>Realized profit</span>
                    <strong>{profit.toFixed(2)} {currency}</strong>
                </div>
                <div className='profit-target-celebration__details'>
                    <span>Target <b>{target.toFixed(2)} {currency}</b></span>
                    <span>Market <b>{market}</b></span>
                    <span>Contract <b>{contractType}</b></span>
                </div>
                <p className='profit-target-celebration__message'>Your bot has stopped placing new trades. Review your Journal before starting another session.</p>
                <button type='button' className='profit-target-celebration__ok' onClick={closeToast}>OK</button>
            </section>
        ),
        {
            position: 'top-center',
            autoClose: false,
            closeOnClick: false,
            pauseOnHover: true,
            pauseOnFocusLoss: false,
            closeButton: false,
            draggable: false,
            className: 'profit-target-toast',
            toastId: PROFIT_TARGET_TOAST_ID,
        }
    );
};

type TradeWinDetails = { name: string; profit: number; currency: string; market: string; contractType: string };
export const tradeWinCelebration = ({ name, profit, currency, market, contractType }: TradeWinDetails) => {
    if (typeof Audio !== 'undefined') {
        const sound = new Audio('/assets/media/coins.mp3');
        sound.volume = 0.58;
        void sound.play().catch(() => undefined);
    }
    return toast(({ closeToast }) => (
        <section className='trade-win-celebration' role='status' aria-live='polite'>
            <div className='trade-win-celebration__sparkles' aria-hidden='true'>✦　✧　✦</div>
            <div className='trade-win-celebration__trophy' aria-hidden='true'>🏆</div>
            <p className='trade-win-celebration__eyebrow'>TRADEPILOT STUDIO · TRADE SETTLED</p>
            <h2>🏆 WIN PROFIT CONFIRMED!</h2>
            <strong className='trade-win-celebration__profit'>+{profit.toFixed(2)} {currency}</strong>
            <p className='trade-win-celebration__bot'>{name}</p>
            <div className='trade-win-celebration__meta'><span>{market}</span><span>{contractType}</span></div>
            <button type='button' onClick={closeToast}>CONTINUE</button>
        </section>
    ), { position: 'top-center', autoClose: 6500, closeOnClick: false, pauseOnHover: true, closeButton: false, className: 'trade-win-toast' });
};
