import { localize } from '@deriv-com/translations';
import { modifyContextMenu } from '../../../utils';

Blockly.Blocks.digit_range_percentage = {
    init() {
        this.jsonInit({
            message0: localize('Last 1,000 ticks: %1 winning digits (percent)'),
            args0: [{ type: 'field_dropdown', name: 'RANGE', options: [
                [localize('Over 2 (3–9)'), 'OVER2'],
                [localize('Under 7 (0–6)'), 'UNDER7'],
            ] }],
            output: 'Number',
            outputShape: Blockly.OUTPUT_SHAPE_ROUND,
            colour: Blockly.Colours.Base.colour,
            colourSecondary: Blockly.Colours.Base.colourSecondary,
            colourTertiary: Blockly.Colours.Base.colourTertiary,
            tooltip: localize('Historical percentage in a complete 1,000-tick sample. Returns -1 until 1,000 digits are available. Not a prediction.'),
            category: Blockly.Categories.Tick_Analysis,
        });
    },
    meta() {
        return { display_name: localize('Last 1,000 tick range percentage'), description: localize('Historical share of Over 2 or Under 7 winning digits in the last 1,000 ticks.') };
    },
    customContextMenu(menu) { modifyContextMenu(menu); },
};

window.Blockly.JavaScript.javascriptGenerator.forBlock.digit_range_percentage = block => {
    const predicate = block.getFieldValue('RANGE') === 'OVER2' ? 'digit >= 3 && digit <= 9' : 'digit >= 0 && digit <= 6';
    return [
        `(function () { var digits = Bot.getLastDigitList() || []; if (digits.length < 1000) return -1; digits = digits.slice(-1000).map(Number); return (digits.filter(function (digit) { return ${predicate}; }).length / 1000) * 100; })()`,
        window.Blockly.JavaScript.javascriptGenerator.ORDER_ATOMIC,
    ];
};
