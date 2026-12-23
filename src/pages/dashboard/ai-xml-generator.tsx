import React, { useState } from 'react';
import { useStore } from '@/hooks/useStore';
import './ai-xml-generator.scss';

type TProps = { handleTabChange: (tab: number) => void };

const REQUIRED_SECTIONS = [
    '1. Trade parameters',
    '2. Purchase conditions',
    '3. Sell conditions',
    '4. Settlement and restart conditions',
    '5. Run once at start',
];

const AiXmlGenerator = ({ handleTabChange }: TProps) => {
    const { load_modal } = useStore();
    const [prompt, setPrompt] = useState('');
    const [xml, setXml] = useState('');
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const generate = async () => {
        setError('');
        setStatus('');
        setXml('');
        if (prompt.trim().length < 12) {
            setError('Describe your strategy in more detail before generating.');
            return;
        }
        setBusy(true);
        try {
            const response = await fetch('/api/generate-bot', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: prompt.trim() }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'XML generation failed.');
            const parser = new DOMParser();
            const doc = parser.parseFromString(data.xml, 'application/xml');
            if (doc.querySelector('parsererror') || doc.documentElement.tagName !== 'xml') {
                throw new Error('The generated XML did not pass the XML parser check. Please refine your request.');
            }
            const allBlocks = Array.from(doc.querySelectorAll('block'));
            const types = allBlocks.map(block => block.getAttribute('type')).filter(Boolean) as string[];
            const required = ['trade_definition', 'before_purchase', 'after_purchase', 'trade_definition_market', 'trade_definition_tradetype', 'trade_definition_contracttype', 'trade_definition_restartbuysell', 'trade_definition_restartonerror', 'trade_definition_tradeoptions', 'trade_again'];
            const missing = required.filter(type => !types.includes(type));
            if (missing.length) throw new Error('The XML is missing required functional blocks: ' + missing.join(', '));
            const topLevel = Array.from(doc.documentElement.children).filter(node => node.tagName === 'block').map(node => node.getAttribute('type'));
            const missingSections = ['trade_definition', 'before_purchase', 'after_purchase'].filter(type => !topLevel.includes(type));
            if (missingSections.length) throw new Error('The XML is missing top-level DBot sections: ' + missingSections.join(', '));
            const registeredBlocks = window.Blockly?.Blocks;
            if (registeredBlocks) {
                const unknown = [...new Set(types.filter(type => !registeredBlocks[type]))];
                if (unknown.length) throw new Error('Deriv Blockly does not recognise these generated block types: ' + unknown.join(', ') + '. The AI must regenerate using supported DBot blocks.');
            }
            const populated = [
                ['Trade parameters', 'block[type="trade_definition"] > statement[name="TRADE_OPTIONS"]'],
                ['Run once at start / initialization', 'block[type="trade_definition"] > statement[name="INITIALIZATION"]'],
                ['Trade amount and duration', 'block[type="trade_definition"] > statement[name="SUBMARKET"]'],
                ['Purchase conditions', 'block[type="before_purchase"] > statement[name="BEFOREPURCHASE_STACK"]'],
                ['Restart and settlement conditions', 'block[type="after_purchase"] > statement[name="AFTERPURCHASE_STACK"]'],
            ];
            const empty = populated.filter(([, selector]) => {
                const statement = doc.querySelector(selector);
                return !statement || statement.children.length === 0;
            }).map(([name]) => name);
            if (empty.length) throw new Error('These required sections are empty: ' + empty.join(', '));
            const afterPurchase = doc.querySelector('block[type="after_purchase"] > statement[name="AFTERPURCHASE_STACK"]');
            if (!afterPurchase || afterPurchase.children.length === 0) throw new Error('The settlement and restart section is empty.');
            if (!afterPurchase?.querySelector('block[type="trade_again"]')) throw new Error('Restart trading conditions must contain trade_again inside the after-purchase section.');
            const tradeOptions = doc.querySelector('block[type="trade_definition"] > statement[name="TRADE_OPTIONS"]');
            for (const type of ['trade_definition_market', 'trade_definition_tradetype', 'trade_definition_contracttype', 'trade_definition_restartbuysell', 'trade_definition_restartonerror']) {
                if (!tradeOptions?.querySelector(`block[type="${type}"]`)) throw new Error(`Trade parameters are missing ${type}.`);
            }
            setXml(data.xml);
            setStatus(`Compiled from a verified Deriv template (${data.strategy || 'strategy'}). Stake: ${data.settings?.baseStake ?? 1}; maximum: ${data.settings?.maxStake ?? 8}; duration: ${data.settings?.duration ?? 1} tick(s). Loading into Bot Builder; trading will not start automatically.`);
            await loadXmlIntoBuilder(data.xml);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not generate the bot.');
        } finally {
            setBusy(false);
        }
    };

    const loadXmlIntoBuilder = async (xmlToLoad: string) => {
        handleTabChange(1);
        const deadline = Date.now() + 15000;
        while (!window.Blockly?.derivWorkspace && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (!window.Blockly?.derivWorkspace) throw new Error('Bot Builder did not finish loading. Your XML is ready; use Load into Bot Builder to retry.');
        await load_modal.loadPremiumBotStrategy(xmlToLoad, 'AI Generated Deriv Bot');
        setStatus('Generated XML automatically loaded into Bot Builder. Review every block and choose demo or real account before running.');
    };

    const loadIntoBuilder = async () => {
        if (!xml) return;
        setBusy(true);
        setError('');
        try {
            await loadXmlIntoBuilder(xml);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not load XML into Bot Builder.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className='tp-ai-xml' aria-labelledby='tp-ai-xml-title'>
            <div className='tp-ai-xml__top'>
                <div>
                    <span className='tp-ai-xml__eyebrow'>TRADEPILOT AI LAB · DERIV DBOT</span>
                    <h2 id='tp-ai-xml-title'>AI XML Bot Generator</h2>
                    <p>Describe your trading idea. AI interprets your request; a deterministic compiler builds the XML from verified Deriv bot templates.</p>
                </div>
                <div className='tp-ai-xml__mark' aria-hidden='true'>✳</div>
            </div>
            <div className='tp-ai-xml__grid'>
                <div className='tp-ai-xml__composer'>
                    <label htmlFor='tp-ai-xml-prompt'>What should your bot do?</label>
                    <textarea id='tp-ai-xml-prompt' value={prompt} onChange={event => setPrompt(event.target.value)} placeholder='Example: Build a Digit Over 3 bot on Volatility 100. Trade for 1 tick with a $1 stake. Buy only when the last digit is 4, 5, 6, 7, 8 or 9. Hold to expiry, stop after $10 loss or $20 profit, and restart only while the limits allow.' maxLength={5000} />
                    <div className='tp-ai-xml__composer-foot'><span>{prompt.length}/5000 characters</span><button type='button' onClick={generate} disabled={busy || prompt.trim().length < 12}>{busy ? 'Generating…' : '✳ Generate XML bot'}</button></div>
                    {error && <p className='tp-ai-xml__error' role='alert'>{error}</p>}
                    {status && <p className='tp-ai-xml__status' role='status'>{status}</p>}
                </div>
                <aside className='tp-ai-xml__sections'>
                    <h3>Required bot sections</h3>
                    <p>The AI selects a supported strategy. The compiler fills and checks every required DBot section:</p>
                    <ul>{REQUIRED_SECTIONS.map(section => <li key={section}><i>✓</i>{section}</li>)}</ul>
                    <small>Sell policy: supported one-tick templates hold to expiry and process settlement; no unsupported early-sell blocks are invented. Requests outside the verified templates are rejected rather than producing guessed XML. Test in Demo first; generation does not prove profitability.</small>
                </aside>
            </div>
            {xml && (
                <div className='tp-ai-xml__result'>
                    <div className='tp-ai-xml__result-head'><div><b>Generated XML</b><span>Structure checks passed · Not yet executed</span></div><button type='button' onClick={() => { void navigator.clipboard?.writeText(xml); setStatus('XML copied to clipboard.'); }}>Copy XML</button></div>
                    <textarea aria-label='Generated XML' readOnly value={xml} />
                    <div className='tp-ai-xml__result-actions'><button type='button' onClick={loadIntoBuilder} disabled={busy}>{busy ? 'Loading…' : 'Load into Bot Builder →'}</button><span>Loading does not start the bot. Check settings and choose demo or real account yourself.</span></div>
                </div>
            )}
        </section>
    );
};

export default AiXmlGenerator;
