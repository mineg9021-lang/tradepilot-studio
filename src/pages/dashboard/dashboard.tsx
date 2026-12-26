import React from 'react';
import './dashboard.scss';
import PremiumBots from '../premium-bots/premium-bots';

type TWorkspaceProps = {
    handleTabChange: (active_number: number) => void;
};

const DashboardComponent = (_props: TWorkspaceProps) => <PremiumBots />;

export default DashboardComponent;
