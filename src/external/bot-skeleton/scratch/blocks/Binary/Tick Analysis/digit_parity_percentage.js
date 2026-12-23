import { localize } from '@deriv-com/translations';
import { modifyContextMenu } from '../../../utils';

Blockly.Blocks.digit_parity_percentage = {
    init() {
        this.jsonInit({
            message0: localize('Last 1,000 ticks: %1 digits (percent)'),
            args0: [{
                type: 'field_dropdown',
                name: 'PARITY',
                options: [
                    [localize('EVEN'), 'EVEN'],
                    [localize('ODD'), 'ODD'],
                ],
            }],
            output: 'Number',
            outputShape: Blockly.OUTPUT_SHAPE_ROUND,
            colour: Blockly.Colours.Base.colour,
            colourSecondary: Blockly.Colours.Base.colourSecondary,
            colourTertiary: Blockly.Colours.Base.colourTertiary,
            tooltip: localize('Historical even or odd frequency in a complete 1,000-tick sample. Returns -1 until 1,000 digits are available. Not a prediction.'),
            category: Blockly.Categories.Tick_Analysis,
        });
    },
    meta() {
        return {
            display_name: localize('Last 1,000 tick Even/Odd percentage'),
            description: localize('Returns the historical percentage of even or odd last digits in the latest 1,000 ticks.'),
        };
    },
    customContextMenu(menu) {
        modifyContextMenu(menu);
    },
};

Blockly.JavaScript.javascriptGenerator.forBlock.digit_parity_percentage = block => {
    const parity = block.getFieldValue('PARITY') === 'EVEN' ? 'EVEN' : 'ODD';
    const predicate = parity === 'EVEN' ? 'digit % 2 === 0' : 'digit % 2 !== 0';
    return [
        `(() => { const digits = Bot.getLastDigitList() || []; if (digits.length < 1000) return -1; const sample = digits.slice(-1000).map(Number); if (sample.some(digit => !Number.isInteger(digit) || digit < 0 || digit > 9)) return -1; return (sample.filter(digit => ${predicate}).length / 1000) * 100; })()`,
        Blockly.JavaScript.javascriptGenerator.ORDER_ATOMIC,
    ];
};
