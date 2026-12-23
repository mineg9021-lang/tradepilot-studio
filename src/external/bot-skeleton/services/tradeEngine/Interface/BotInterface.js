import { observer as globalObserver } from '../../../utils/observer';
import { createDetails } from '../utils/helpers';

const isTradePilotOver2Eligible = () => {
    // This function runs in the page's native JavaScript context, outside DBot's
    // isolated JS interpreter, so it can safely read the live browser signal.
    const signal = typeof window !== 'undefined' ? window.TradePilotSniperSignal : undefined;
    const receivedAt = Number(signal?.receivedAt);

    return Boolean(
        signal?.symbol === 'R_100' &&
        signal?.over2?.eligible === true &&
        Number.isFinite(receivedAt) &&
        Date.now() - receivedAt >= 0 &&
        Date.now() - receivedAt <= 5000 &&
        signal?.analysis?.sampleSize === 1000 &&
        Number(signal?.over2?.historicalShare) >= 80 &&
        Number(signal?.over2?.recentAbove) >= 16
    );
};

const getBotInterface = tradeEngine => {
    const getDetail = i => createDetails(tradeEngine.data.contract)[i];

    return {
        init: (...args) => tradeEngine.init(...args),
        start: (...args) => tradeEngine.start(...args),
        stop: (...args) => tradeEngine.stop(...args),
        purchase: contract_type => {
            if (typeof window !== 'undefined' && window.TradePilotProfitTargetReached === true) {
                // Prevent the Blockly interpreter from sending another Deriv buy after the target.
                globalObserver.emit('bot.trade_again', false);
                return Promise.resolve();
            }
            if (contract_type === 'DIGITEVEN' || contract_type === 'DIGITODD') {
                // Do not carry the parent Over 2 prediction (2) into a parity contract.
                const parityOptions = { ...tradeEngine.tradeOptions };
                delete parityOptions.prediction;
                return tradeEngine.purchase(contract_type, parityOptions);
            }
            return tradeEngine.purchase(contract_type);
        },
        getLastDigit: () => Number.isInteger(tradeEngine.latestTickDigit) ? tradeEngine.latestTickDigit : null,
        getAskPrice: contract_type => Number(getProposal(contract_type, tradeEngine).ask_price),
        getPayout: contract_type => Number(getProposal(contract_type, tradeEngine).payout),
        getPurchaseReference: () => tradeEngine.getPurchaseReference(),
        isSellAvailable: () => tradeEngine.isSellAtMarketAvailable(),
        sellAtMarket: () => tradeEngine.sellAtMarket(),
        getSellPrice: () => getSellPrice(tradeEngine),
        isResult: result => getDetail(10) === result,
        isTradeAgain: result => globalObserver.emit('bot.trade_again', result),
        readDetails: i => getDetail(i - 1),
        getTradePilotOver2Eligibility: isTradePilotOver2Eligible,
    };
};

const getProposal = (contract_type, tradeEngine) => {
    return tradeEngine.data.proposals.find(
        proposal =>
            proposal.contract_type === contract_type &&
            proposal.purchase_reference === tradeEngine.getPurchaseReference()
    );
};

const getSellPrice = tradeEngine => {
    return tradeEngine.getSellPrice();
};

export default getBotInterface;
