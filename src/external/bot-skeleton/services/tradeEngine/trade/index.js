import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { getLocalizedErrorMessage } from '@/constants/backend-error-messages';
import { createError } from '../../../utils/error';
import { observer as globalObserver } from '../../../utils/observer';
import { api_base } from '../../api/api-base';
import { checkBlocksForProposalRequest, doUntilDone } from '../utils/helpers';
import { expectInitArg } from '../utils/sanitize';
import { proposalsReady, start } from './state/actions';
import * as constants from './state/constants';
import rootReducer from './state/reducers';
import Balance from './Balance';
import OpenContract from './OpenContract';
import Proposal from './Proposal';
import Purchase from './Purchase';
import Sell from './Sell';
import Ticks from './Ticks';
import Total from './Total';

const watchBefore = (store, engine) =>
    watchScope({
        engine,
        store,
        stopScope: constants.DURING_PURCHASE,
        passScope: constants.BEFORE_PURCHASE,
        passFlag: 'proposalsReady',
    });

const watchDuring = (store, engine) =>
    watchScope({
        engine,
        store,
        stopScope: constants.STOP,
        passScope: constants.DURING_PURCHASE,
        passFlag: 'openContract',
    });

/* Keep the consumed tick cursor on each TradeEngine instance. A module-level
 * cursor lets one bot consume a tick for every other bot and can strand their
 * entry watchers when all engines receive the same tick epoch.
 */
const watchScope = ({ store, engine, stopScope, passScope, passFlag }) => {
    // in case watch is called after stop is fired
    const initialState = store.getState();
    if (initialState.scope === stopScope) {
        return Promise.resolve(false);
    }

    // Tick history can seed newTick before the bot starts watching. Consume the
    // available tick immediately when the requested scope is ready; otherwise
    // the first purchase can wait indefinitely for another tick event.
    if (
        initialState.scope === passScope &&
        initialState[passFlag] &&
        initialState.newTick !== undefined &&
        initialState.newTick !== engine.prevTick
    ) {
        engine.prevTick = initialState.newTick;
        return Promise.resolve(true);
    }

    return new Promise(resolve => {
        const unsubscribe = store.subscribe(() => {
            const newState = store.getState();

            if (newState.scope === stopScope) {
                unsubscribe();
                resolve(false);
                return;
            }

            // Check readiness before comparing tick IDs. PROPOSALS_READY can be
            // dispatched after the latest tick has already arrived; returning
            // early for an unchanged tick would otherwise strand the watcher.
            if (
                newState.scope === passScope &&
                newState[passFlag] &&
                newState.newTick !== undefined &&
                newState.newTick !== engine.prevTick
            ) {
                engine.prevTick = newState.newTick;
                unsubscribe();
                resolve(true);
                return;
            }

        });
    });
};

export default class TradeEngine extends Balance(Purchase(Sell(OpenContract(Proposal(Ticks(Total(class {}))))))) {
    constructor($scope) {
        super();
        this.observer = $scope.observer;
        this.$scope = $scope;
        this.data = {
            contract: {},
            proposals: [],
        };
        this.subscription_id_for_accumulators = null;
        this.is_proposal_requested_for_accumulators = false;
        this.store = createStore(rootReducer, applyMiddleware(thunk));
        this.apiSubscriptions = {};
        this.observedApi = null;
        // API authorization can finish after the Blockly engine is constructed.
        // Rebind this engine's stream listeners whenever Deriv authorizes a new API instance.
        this.onApiAuthorized = () => this.observe();
        globalObserver.register('api.authorize', this.onApiAuthorized);
        this.observe();
    }

    init(...args) {
        const [token, options] = expectInitArg(args);
        const { symbol } = options;

        this.initArgs = args;
        this.options = options;
        this.observe();
        this.startPromise = this.loginAndGetBalance(token);

        // Always attach this bot's tick listener. ticks_history_promise only says that
        // history was requested; it does not mean this TradeEngine has a live monitor.
        // Skipping monitor when another component already requested history leaves every
        // before-purchase watcher without NEW_TICK events, so bots remain stuck waiting.
        this.watchTicks(symbol);
    }

    start(tradeOptions) {
        // Reset the session guard only when the user explicitly starts a new bot run.
        this.profitTargetReached = false;
        if (typeof window !== 'undefined') window.TradePilotProfitTargetReached = false;
        if (!this.options) {
            throw createError('NotInitialized', getLocalizedErrorMessage('NotInitialized'));
        }

        globalObserver.emit('bot.running');

        const validated_trade_options = this.validateTradeOptions(tradeOptions);

        this.tradeOptions = { ...validated_trade_options, symbol: this.options.symbol };
        // A fresh run may consume the latest tick already seeded by watchTicks().
        // Reset the previous-run cursor so first entry does not require a second tick.
        this.prevTick = undefined;
        this.store.dispatch(start());
        this.checkLimits(validated_trade_options);

        this.makeDirectPurchaseDecision();
    }

    loginAndGetBalance(token) {
        if (this.token === token) {
            return Promise.resolve();
        }
        // for strategies using total runs, GetTotalRuns function is trying to get loginid and it gets called before Proposals calls.
        // the below required loginid to be set in Proposal calls where loginAndGetBalance gets resolved.
        // Earlier this used to happen as soon as we get ticks_history response and by the time GetTotalRuns gets called we have required info.
        this.accountInfo = api_base.account_info;
        this.token = api_base.token;
        return new Promise(resolve => {
            // Try to recover from a situation where API doesn't give us a correct response on
            // "proposal_open_contract" which would make the bot run forever. When there's a "sell"
            // event, wait a couple seconds for the API to give us the correct "proposal_open_contract"
            // response, if there's none after x seconds. Send an explicit request, which _should_
            // solve the issue. This is a backup!
            const subscription = api_base.api.onMessage().subscribe(({ data }) => {
                if (data.msg_type === 'transaction' && data.transaction.action === 'sell') {
                    this.transaction_recovery_timeout = setTimeout(() => {
                        const { contract } = this.data;
                        const is_same_contract = contract.contract_id === data.transaction.contract_id;
                        const is_open_contract = contract.status === 'open';
                        if (is_same_contract && is_open_contract) {
                            doUntilDone(() => {
                                api_base.api.send({ proposal_open_contract: 1, contract_id: contract.contract_id });
                            }, ['PriceMoved']);
                        }
                    }, 1500);
                }
                resolve();
            });
            api_base.pushSubscription(subscription);
        });
    }

    observe() {
        const api = api_base.api;
        if (!api) return;

        // A reconnect or account switch replaces the Live API object. Subscriptions
        // attached to the previous object do not receive messages from the new socket.
        if (this.observedApi !== api) {
            Object.values(this.apiSubscriptions || {}).forEach(subscription => {
                subscription?.unsubscribe?.();
            });
            this.apiSubscriptions = {};
            this.observedApi = api;
        }

        this.observeOpenContract();
        this.observeBalance();
        this.observeProposals();
    }

    watch(watchName) {
        if (watchName === 'before') {
            return watchBefore(this.store, this);
        }
        return watchDuring(this.store, this);
    }

    makeDirectPurchaseDecision() {
        const { has_payout_block, is_basis_payout } = checkBlocksForProposalRequest();
        this.is_proposal_subscription_required = has_payout_block || is_basis_payout;

        if (this.is_proposal_subscription_required) {
            this.makeProposals({ ...this.options, ...this.tradeOptions });
            this.checkProposalReady();
        } else {
            this.store.dispatch(proposalsReady());
        }
    }
}
