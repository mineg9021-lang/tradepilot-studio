import { localize } from '@deriv-com/translations';
import { modifyContextMenu } from '../../../utils';

Blockly.Blocks.digit_range_percentage = {
    init() {
        this.jsonInit({
            message0: localize('Recent ticks: %1 winning digits (percent)'),
            args0: [{ type: 'field_dropdown', name: 'RANGE', options: [
                [localize('Over 2 (3–9)'), 'OVER2'],
                [localize('Under 7 (0–6)'), 'UNDER7'],
            ] }],
            output: 'Number',
            outputShape: Blockly.OUTPUT_SHAPE_ROUND,
            colour: Blockly.Colours.Base.colour,
            colourSecondary: Blockly.Colours.Base.colourSecondary,
            colourTertiary: Blockly.Colours.Base.colourTertiary,
            tooltip: localize('Historical percentage in the latest available sample (minimum 20 ticks). Not a prediction.'),
            category: Blockly.Categories.Tick_Analysis,
        });
    },
    meta() {
        return { display_name: localize('Recent tick range percentage'), description: localize('Historical share of Over 2 or Under 7 winning digits in the latest available sample, using at least 20 ticks.') };
    },
    customContextMenu(menu) { modifyContextMenu(menu); },
};

// Keep generated DBot scripts ES5-compatible.
window.Blockly.JavaScript.javascriptGenerator.forBlock.digit_range_percentage = function (block) {
    var predicate = block.getFieldValue('RANGE') === 'OVER2' ? 'digit >= 3 && digit <= 9' : 'digit >= 0 && digit <= 6';
    return [
        '(function () { var digits = Bot.getLastDigitList() || []; digits = digits.slice(-1000).map(Number); if (digits.length < 20) return -1; for (var i = 0; i < digits.length; i++) { if (digits[i] !== Math.floor(digits[i]) || digits[i] < 0 || digits[i] > 9) return -1; } return (digits.filter(function (digit) { return ' + predicate + '; }).length / digits.length) * 100; })()',
        window.Blockly.JavaScript.javascriptGenerator.ORDER_ATOMIC,
    ];
};
