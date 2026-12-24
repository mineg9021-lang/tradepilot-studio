import React from 'react';
import { MessageTypes } from '@/external/bot-skeleton';
import { useStore } from '@/hooks/useStore';
import { volatilityOver2Bot, Over2BotUpdate } from '@/services/volatility-over2-bot';
import './over2-bot-control.scss';

const Over2BotControl = () => {
    const { client, journal } = useStore();
    const [update, setUpdate] = React.useState<Over2BotUpdate>({
        status: 'idle',
        message: 'Demo-only AI Over 2 bot. Stake $0.35 per trade.',
    });
    const [busy, setBusy] = React.useState(false);

    const start = async () => {
        setBusy(true);
        try {
            await volatilityOver2Bot.start(setUpdate, client.loginid);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Unable to start AI Over 2 bot.';
            setUpdate({ status: 'error', message });
            journal.pushMessage(message, MessageTypes.ERROR, '');
        } finally {
            setBusy(false);
        }
    };

    const stop = async () => {
        setBusy(true);
        try {
            await volatilityOver2Bot.stop();
            setUpdate(current => ({
                ...current,
                status: current.status === 'open' ? 'open' : 'stopped',
                message: current.status === 'open'
                    ? 'Stop requested. The open contract will settle normally.'
                    : 'AI Over 2 bot stopped.',
            }));
        } finally {
            setBusy(false);
        }
    };

    React.useEffect(() => () => {
        void volatilityOver2Bot.stop();
    }, []);

    const isActive = ['scanning', 'buying', 'open'].includes(update.status);

    return (
        <section className='over2-ai' aria-label='AI Over 2 bot'>
            <div className='over2-ai__heading'>
                <div>
                    <strong>AI OVER 2 BOT</strong>
                    <div className='over2-ai__meta'>13 Volatility Indices · 1,000 ticks · $0.35 stake</div>
                </div>
                {update.status === 'scanning' && (
                    <div className='over2-ai__orbit' aria-label='Scanning markets'>
                        <span className='over2-ai__orbit-ring over2-ai__orbit-ring--clockwise' />
                        <span className='over2-ai__orbit-ring over2-ai__orbit-ring--counter' />
                        <span className='over2-ai__orbit-core' />
                    </div>
                )}
            </div>
            <p className='over2-ai__message' role='status'>{update.message}</p>
            {update.market && update.status !== 'scanning' && (
                <div className='over2-ai__market'>Selected market: <strong>{update.market}</strong></div>
            )}
            <button
                type='button'
                className={`over2-ai__button ${isActive ? 'over2-ai__button--stop' : ''}`}
                disabled={busy || update.status === 'open'}
                onClick={isActive ? stop : start}
            >
                {busy ? 'Please wait…' : update.status === 'open' ? 'Trade settling…' : isActive ? 'Stop AI bot' : 'Start AI bot'}
            </button>
            <div className='over2-ai__safety'>Demo accounts only. Historical digit frequency does not guarantee the next result.</div>
        </section>
    );
};

export default Over2BotControl;
