import React from 'react';
import classNames from 'classnames';
import Text from '@/components/shared_ui/text';
import {
    LabelPairedCircleCheckMdRegularIcon,
    LabelPairedCircleXmarkMdRegularIcon,
} from '@deriv/quill-icons/LabelPaired';
import { Localize } from '@deriv-com/translations';
import { useStore } from '@/hooks/useStore';

type TContractResultOverlayProps = {
    profit: number;
};

const ContractResultOverlay = ({ profit }: TContractResultOverlayProps) => {
    const { client } = useStore();
    const has_won_contract = profit >= 0;
    const currency = client?.currency || 'USD';
    const money_result = Number.isFinite(profit)
        ? new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(profit)
        : `${currency} 0.00`;

    return (
        <div
            className={classNames('db-contract-card__result', {
                'db-contract-card__result--won': has_won_contract,
                'db-contract-card__result--lost': !has_won_contract,
            })}
        >
            <Text weight='bold' className='db-contract-card__result-caption'>
                {has_won_contract ? (
                    <React.Fragment>
                        <Localize i18n_default_text='Profit' />
                        <LabelPairedCircleCheckMdRegularIcon className='db-contract-card__result-icon' color='green' />
                    </React.Fragment>
                ) : (
                    <React.Fragment>
                        <Localize i18n_default_text='Loss' />
                        <LabelPairedCircleXmarkMdRegularIcon className='db-contract-card__result-icon' color='red' />
                    </React.Fragment>
                )}
            </Text>
            <strong className='db-contract-card__result-amount' aria-live='polite'>💵 {money_result}</strong>
        </div>
    );
};

export default ContractResultOverlay;
