import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { MessageTypes } from '@/external/bot-skeleton';
import { isDemoAccount } from '@/utils/account-helpers';
import {
    OVER2_STAKE,
    VolatilityOver2Scanner,
    Over2ScannerUpdate,
} from './volatility-over2-scanner';

type BotStatus = 'idle' | 'scanning' | 'buying' | 'open' | 'stopped' | 'error';

export type Over2BotUpdate = {
    status: BotStatus;
    message: string;
    market?: string;
    contractId?: number;
};

type JournalWriter = (message: string, messageType: string) => void;
type UpdateListener = (update: Over2BotUpdate) => void;

const CONTRACT_TYPE = 'DIGITOVER';
const DURATION = 1;
const DURATION_UNIT = 't';
const BARRIER = '2';

const getResponseError = (response: any): Error | null =>
    response?.error ? new Error(response.error.message || 'Deriv request failed.') : null;

/**
 * Demo-only Over 2 auto trader. The scanner supplies a qualifying market;
 * this controller owns the single-flight proposal/buy/settlement lifecycle.
 */
export class VolatilityOver2Bot {
    private scanner = new VolatilityOver2Scanner();
    private status: BotStatus = 'idle';
    private stopped = true;
    private tradeInProgress = false;
    private api: any = null;
    private contractSubscription: { unsubscribe: () => void } | null = null;
    private contractSubscriptionId: string | null = null;
    private listener: UpdateListener | null = null;
    private journal: JournalWriter;

    constructor(journal: JournalWriter) {
        this.journal = journal;
    }

    async start(listener: UpdateListener, loginid: string): Promise<void> {
        if (this.status === 'scanning' || this.status === 'buying' || this.status === 'open') {
            throw new Error('The AI Over 2 bot is already running.');
        }
        if (!loginid || !isDemoAccount(loginid)) {
            throw new Error('For safety, the AI Over 2 bot can trade on demo accounts only. Switch to a demo account first.');
        }

        const api = api_base.api;
        if (!api || !api_base.is_authorized || !api_base.account_info) {
            throw new Error('Connect and authorize your Deriv demo account before starting the bot.');
        }
        if (api_base.account_info.loginid !== loginid) {
            throw new Error('The active Deriv account changed. Reconnect and try again.');
        }

        this.api = api;
        this.listener = listener;
        this.stopped = false;
        this.tradeInProgress = false;
        this.setStatus('scanning', 'AI is scanning all 13 Volatility Indices using the latest 1,000 ticks.');

        try {
            await this.scanner.start(update => {
                if (this.stopped || this.tradeInProgress || !update.selected) return;
                void this.executeSelectedMarket(update);
            });
        } catch (error) {
            this.setStatus('error', error instanceof Error ? error.message : 'Unable to start the market scanner.');
            this.stopped = true;
            throw error;
        }
    }

    async stop(): Promise<void> {
        this.stopped = true;
        await this.scanner.stop();
        if (this.status === 'scanning') this.setStatus('stopped', 'AI Over 2 bot stopped.');
        // An already purchased contract is left to settle normally; we never force-sell it.
    }

    private async executeSelectedMarket(update: Over2ScannerUpdate): Promise<void> {
        const selected = update.selected;
        if (!selected || this.stopped || this.tradeInProgress) return;
        this.tradeInProgress = true;
        this.setStatus('buying', `Qualifying market found: ${selected.name}. Submitting Over 2 trade.`, selected.name);
        await this.scanner.stop();

        try {
            const api = this.api;
            const account = api_base.account_info as any;
            const currency = account?.currency;
            const loginid = account?.loginid;
            if (!api || !loginid || !isDemoAccount(loginid) || !currency) {
                throw new Error('Demo account authorization or account currency is unavailable. No trade was placed.');
            }

            const proposalResponse = await api.send({
                proposal: 1,
                amount: OVER2_STAKE,
                basis: 'stake',
                contract_type: CONTRACT_TYPE,
                currency,
                duration: DURATION,
                duration_unit: DURATION_UNIT,
                barrier: BARRIER,
                underlying_symbol: selected.symbol,
            });
            const proposalError = getResponseError(proposalResponse);
            if (proposalError) throw proposalError;
            const proposal = proposalResponse?.proposal;
            if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) {
                throw new Error('Deriv did not return a valid Over 2 proposal. No purchase was submitted.');
            }

            // Re-check account identity immediately before the irreversible buy request.
            const latestLoginId = (api_base.account_info as any)?.loginid;
            if (latestLoginId !== loginid || !isDemoAccount(latestLoginId)) {
                throw new Error('The active account changed before purchase. Trade blocked.');
            }

            const buyResponse = await api.send({
                buy: proposal.id,
                price: Number(proposal.ask_price),
            });
            const buyError = getResponseError(buyResponse);
            if (buyError) throw buyError;
            const buy = buyResponse?.buy;
            if (!buy?.contract_id) throw new Error('Deriv did not confirm the purchase.');

            this.journal(`AI Over 2: bought ${selected.name} for ${OVER2_STAKE.toFixed(2)} ${currency}. Contract #${buy.contract_id}.`, MessageTypes.SUCCESS);
            this.setStatus('open', `Trade active on ${selected.name}. Waiting for settlement.`, selected.name, buy.contract_id);
            await this.waitForSettlement(buy.contract_id, selected.name);

            this.tradeInProgress = false;
            if (this.stopped) {
                this.setStatus('stopped', 'Trade settled. AI Over 2 bot stopped.');
                return;
            }
            this.journal('AI Over 2: contract settled. Restarting the 13-market scan.', MessageTypes.NOTIFY);
            this.setStatus('scanning', 'Trade settled. Scanning all 13 markets again.');
            await this.scanner.start(next => {
                if (this.stopped || this.tradeInProgress || !next.selected) return;
                void this.executeSelectedMarket(next);
            });
        } catch (error) {
            this.tradeInProgress = false;
            const message = error instanceof Error ? error.message : 'AI Over 2 trade failed.';
            this.journal(`AI Over 2 stopped: ${message}`, MessageTypes.ERROR);
            this.setStatus('error', message, selected.name);
            this.stopped = true;
            await this.scanner.stop();
        }
    }

    private waitForSettlement(contractId: number, market: string): Promise<void> {
        const api = this.api;
        if (!api) return Promise.reject(new Error('Deriv connection was lost before settlement.'));
        return new Promise((resolve, reject) => {
            let settled = false;
            const finish = (error?: Error) => {
                if (settled) return;
                settled = true;
                this.contractSubscription?.unsubscribe();
                this.contractSubscription = null;
                const subscriptionId = this.contractSubscriptionId;
                this.contractSubscriptionId = null;
                if (subscriptionId) void api.send({ forget: subscriptionId }).catch(() => undefined);
                if (error) reject(error);
                else resolve();
            };

            this.contractSubscription = api.onMessage().subscribe(({ data }: any) => {
                if (data?.msg_type !== 'proposal_open_contract') return;
                const contract = data.proposal_open_contract;
                if (Number(contract?.contract_id) !== Number(contractId)) return;
                if (contract.is_sold || contract.status === 'sold' || contract.status === 'won' || contract.status === 'lost') {
                    const profit = Number(contract.profit);
                    const result = profit > 0 ? 'won' : 'lost';
                    this.journal(`AI Over 2: ${market} contract ${result}. Result: ${profit.toFixed(2)}.`, MessageTypes.SUCCESS);
                    finish();
                }
            });

            api.send({ proposal_open_contract: 1, contract_id: contractId, subscribe: 1 })
                .then((response: any) => {
                    const error = getResponseError(response);
                    if (error) {
                        finish(error);
                        return;
                    }
                    this.contractSubscriptionId = response?.subscription?.id ?? null;
                    const contract = response?.proposal_open_contract;
                    if (contract?.is_sold || contract?.status === 'sold' || contract?.status === 'won' || contract?.status === 'lost') {
                        const profit = Number(contract.profit);
                        this.journal(`AI Over 2: ${market} contract settled. Result: ${profit.toFixed(2)}.`, MessageTypes.SUCCESS);
                        finish();
                    }
                })
                .catch((error: Error) => finish(error));
        });
    }

    private setStatus(status: BotStatus, message: string, market?: string, contractId?: number): void {
        this.status = status;
        this.listener?.({ status, message, market, contractId });
        if (status === 'scanning' || status === 'buying') {
            this.journal(message, MessageTypes.NOTIFY);
        }
    }
}

export const volatilityOver2Bot = new VolatilityOver2Bot;
