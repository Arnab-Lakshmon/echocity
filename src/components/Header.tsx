import React from 'react';
import { PageId } from '../types';
import { Megaphone, LayoutDashboard, PlusCircle } from 'lucide-react';

interface HeaderProps {
  currentPage: PageId;
  setCurrentPage: (page: PageId) => void;
}

export default function Header({ currentPage, setCurrentPage }: HeaderProps) {
  return (
    <header className="w-full bg-[#F7F3EE] border-b border-[#14213D]/15 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Brand Identity */}
        <div 
          className="flex items-start gap-3 cursor-pointer select-none group"
          onClick={() => setCurrentPage('home')}
          id="brand-logo"
        >
          <div className="p-2 bg-[#14213D] text-[#F7F3EE] rounded-sm transition-transform group-hover:scale-105">
            <Megaphone className="w-6 h-6 stroke-[1.5]" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-2xl font-bold text-[#14213D] tracking-tight">EchoCity</span>
              <span className="text-xs font-mono text-[#14213D]/60 bg-[#14213D]/5 px-1.5 py-0.5 rounded-sm">v1.0 (CIVIC)</span>
            </div>
            <p className="text-xs text-[#14213D]/75 font-sans mt-0.5 tracking-wide">
              Every report echoes until it's resolved.
            </p>
          </div>
        </div>

        {/* Navigation Tabs - Flat outline buttons */}
        <nav className="flex flex-wrap items-center gap-3" id="main-nav">
          <button
            id="nav-home"
            onClick={() => setCurrentPage('home')}
            className={`px-4 py-2 text-sm font-medium font-sans border transition-all cursor-pointer ${
              currentPage === 'home'
                ? 'bg-[#14213D] text-[#F7F3EE] border-[#14213D]'
                : 'bg-transparent text-[#14213D] border-[#14213D]/25 hover:border-[#14213D] hover:bg-[#14213D]/5'
            } rounded-sm`}
          >
            Home Registry
          </button>
          
          <button
            id="nav-report"
            onClick={() => setCurrentPage('report')}
            className={`px-4 py-2 text-sm font-medium font-sans border transition-all cursor-pointer flex items-center gap-2 ${
              currentPage === 'report'
                ? 'bg-[#FF6B35] text-white border-[#FF6B35] shadow-[2px_2px_0px_#14213D]'
                : 'bg-transparent text-[#14213D] border-[#14213D]/25 hover:border-[#FF6B35] hover:text-[#FF6B35] hover:bg-[#FF6B35]/5'
            } rounded-sm`}
          >
            <PlusCircle className="w-4 h-4 stroke-[2]" />
            Report an Issue
          </button>

          <button
            id="nav-dashboard"
            onClick={() => setCurrentPage('dashboard')}
            className={`px-4 py-2 text-sm font-medium font-sans border transition-all cursor-pointer flex items-center gap-2 ${
              currentPage === 'dashboard'
                ? 'bg-[#14213D] text-[#F7F3EE] border-[#14213D]'
                : 'bg-transparent text-[#14213D] border-[#14213D]/25 hover:border-[#14213D] hover:bg-[#14213D]/5'
            } rounded-sm`}
          >
            <LayoutDashboard className="w-4 h-4 stroke-[1.5]" />
            Civic Dashboard
          </button>
        </nav>
      </div>
    </header>
  );
}
