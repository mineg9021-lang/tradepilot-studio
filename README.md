# TradePilot Studio

A demo-first, web-based Deriv trading workspace with a visual strategy builder, market data, account connectivity, and risk controls.

## Current foundation

The initial React, TypeScript, and Vite dashboard scaffold is in place.

- Responsive trading dashboard and navigation
- Demo-first workspace presentation
- Deriv authorization entry point configured from environment variables
- Strategy builder, market watch, activity, and risk-control interface placeholders
- Development server configured for port 4003

## Next implementation milestones

1. Complete and test Deriv OAuth callback handling.
2. Establish a secure Deriv WebSocket session and retrieve authorized account details.
3. Add live market subscriptions and charting.
4. Integrate the visual Blockly strategy builder.
5. Implement strategy validation, risk limits, execution controls, and emergency stop.

## Development

```bash
npm install
cp .env.example .env
npm run dev
```

Set the registered Deriv application ID and exact redirect URL in your local `.env` file. The example file contains only public configuration values.

## Safety

- Never commit Deriv access tokens, session credentials, or other secrets.
- Keep demo trading as the default environment.
- Live trading must remain disabled until explicit user controls, risk safeguards, and testing are complete.
- No strategy or return is guaranteed to be profitable.
