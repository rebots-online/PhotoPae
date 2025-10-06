/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import { WalletIcon, LogoutIcon, UserCircleIcon } from './icons';

const SparkleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.898 20.624l-.219.874-.219-.874a1.5 1.5 0 00-1.023-1.023l-.874-.219.874-.219a1.5 1.5 0 001.023-1.023l.219-.874.219.874a1.5 1.5 0 001.023 1.023l.874.219-.874.219a1.5 1.5 0 00-1.023 1.023z" />
  </svg>
);

interface HeaderProps {
    user: { name: string; credits: number; } | null;
    onLogout: () => void;
    onBuyCredits: () => void;
}

const Header: React.FC<HeaderProps> = ({ user, onLogout, onBuyCredits }) => {
  return (
    <header className="w-full py-4 px-4 sm:px-8 border-b border-gray-700 bg-gray-800/30 backdrop-blur-sm sticky top-0 z-50">
      <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SparkleIcon className="w-6 h-6 text-blue-400" />
            <h1 className="text-xl font-bold tracking-tight text-gray-100">
                Pixshop
            </h1>
          </div>
          {user && (
            <div className="flex items-center gap-3 sm:gap-4">
                <div className="flex items-center gap-2 bg-black/20 p-2 pr-3 rounded-full border border-gray-700">
                    <WalletIcon className="w-5 h-5 text-green-400"/>
                    <span className="font-semibold text-gray-200 text-sm">{user.credits} Credits</span>
                </div>
                <button 
                    onClick={onBuyCredits}
                    className="hidden sm:block bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-4 rounded-full text-sm transition-colors"
                >
                    Buy Credits
                </button>
                 <div className="h-8 w-px bg-gray-600 hidden sm:block"></div>
                <div className="flex items-center gap-2">
                    <UserCircleIcon className="w-6 h-6 text-gray-400" />
                    <span className="hidden sm:block font-medium text-gray-300">{user.name}</span>
                </div>
                <button 
                    onClick={onLogout}
                    className="p-2 rounded-full hover:bg-white/10 transition-colors"
                    aria-label="Logout"
                >
                    <LogoutIcon className="w-5 h-5 text-gray-400" />
                </button>
            </div>
          )}
      </div>
    </header>
  );
};

export default Header;