import { localize } from '@deriv-com/translations';
import { modifyContextMenu } from '../../../utils';

Blockly.Blocks.digit_parity_percentage = {
    init() {
        this.jsonInit({
            message0: localize('Recent ticks: %1 digits (count)'),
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
            tooltip: localize('Count of matching even or odd digits in the latest 30 available ticks.'),
            category: Blockly.Categories.Tick_Analysis,
        });
    },
    meta() {
        return {
            display_name: localize('Recent tick Even/Odd count'),
            description: localize('Returns the count of even or odd last digits in the latest 30 available ticks.'),
        };
    },
    customContextMenu(menu) {
        modifyContextMenu(menu);
    },
};

// DBot's generated-script parser expects ES5 syntax.
window.Blockly.JavaScript.javascriptGenerator.forBlock.digit_parity_percentage = function (block) {
    var parity = block.getFieldValue('PARITY') === 'EVEN' ? 'EVEN' : 'ODD';
    var predicate = parity === 'EVEN' ? 'digit % 2 === 0' : 'digit % 2 !== 0';
    return [
        '(function () { var digits = Bot.getLastDigitList() || []; digits = digits.slice(-30).map(Number); if (digits.length < 1) return -1; for (var i = 0; i < digits.length; i++) { if (digits[i] !== Math.floor(digits[i]) || digits[i] < 0 || digits[i] > 9) return -1; } return digits.filter(function (digit) { return ' + predicate + '; }).length; })()',
        window.Blockly.JavaScript.javascriptGenerator.ORDER_ATOMIC,
    ];
};
