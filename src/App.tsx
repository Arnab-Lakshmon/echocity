import React, { useState, useEffect } from 'react';
import { PageId, Report, Case } from './types';
import Header from './components/Header';
import HomeView from './components/HomeView';
import ReportView from './components/ReportView';
import DashboardView from './components/DashboardView';
import { seedDatabaseIfEmpty, mapFirestoreReport } from './utils/db-helpers';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { db } from './firebase';

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageId>('home');
  const [reports, setReports] = useState<Report[]>([]);
  const [cases, setCases] = useState<Case[]>([]);
  const [isSeeding, setIsSeeding] = useState(false);

  // Load and seed on mount, then listen in real-time
  const syncData = async () => {
    setIsSeeding(true);
    try {
      await seedDatabaseIfEmpty();
    } catch (error) {
      console.error('Failed to seed Firestore database:', error);
    } finally {
      setIsSeeding(false);
    }
  };

  useEffect(() => {
    // Run the initial seeding if needed
    syncData();

    // Set up real-time listener for reports
    const qReports = query(collection(db, 'reports'));
    const unsubscribeReports = onSnapshot(qReports, (snapshot) => {
      const allReports: Report[] = [];
      snapshot.forEach((docSnap) => {
        allReports.push(mapFirestoreReport(docSnap.id, docSnap.data()));
      });
      // Sort reports by createdAt descending
      allReports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setReports(allReports);
      
      // Update LocalStorage to keep offline fallback updated
      try {
        localStorage.setItem('echocity_reports', JSON.stringify(allReports));
      } catch (err) {
        console.warn('Failed saving reports to LocalStorage in snapshot', err);
      }
    }, (error) => {
      console.error("Error listening to reports collection:", error);
    });

    // Set up real-time listener for cases
    const qCases = query(collection(db, 'cases'));
    const unsubscribeCases = onSnapshot(qCases, (snapshot) => {
      const allCases: Case[] = [];
      snapshot.forEach((docSnap) => {
        allCases.push({ id: docSnap.id, ...docSnap.data() } as Case);
      });
      // Sort cases by createdAt descending
      allCases.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setCases(allCases);
      
      // Update LocalStorage to keep offline fallback updated
      try {
        localStorage.setItem('echocity_cases', JSON.stringify(allCases));
      } catch (err) {
        console.warn('Failed saving cases to LocalStorage in snapshot', err);
      }
    }, (error) => {
      console.error("Error listening to cases collection:", error);
    });

    return () => {
      unsubscribeReports();
      unsubscribeCases();
    };
  }, []);

  const handleReportSubmitted = async (newReport: Report) => {
    // Reload database content to get auto-grouped cases and reports
    await syncData();
    // Navigate to dashboard where user can track cases
    setCurrentPage('dashboard');
  };

  const renderCurrentView = () => {
    switch (currentPage) {
      case 'home':
        return (
          <HomeView 
            reports={reports} 
            setCurrentPage={setCurrentPage} 
            onRefresh={syncData}
            isSeeding={isSeeding}
          />
        );
      case 'report':
        return (
          <ReportView 
            onReportSubmitted={handleReportSubmitted} 
            setCurrentPage={setCurrentPage}
          />
        );
      case 'dashboard':
        return (
          <DashboardView 
            cases={cases} 
            reports={reports} 
            setCurrentPage={setCurrentPage}
            onRefresh={syncData}
            isSeeding={isSeeding}
          />
        );
      default:
        return (
          <HomeView 
            reports={reports} 
            setCurrentPage={setCurrentPage} 
            onRefresh={syncData}
            isSeeding={isSeeding}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F3EE] flex flex-col text-[#1A1A1A]" id="app-container">
      {/* Platform Header */}
      <Header currentPage={currentPage} setCurrentPage={setCurrentPage} />

      {/* Main Content Area */}
      <main className="flex-grow">
        {renderCurrentView()}
      </main>

      {/* Platform Footer */}
      <footer className="w-full bg-[#F7F3EE] border-t border-[#14213D]/15 mt-16 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col">
            <span className="font-serif text-lg font-bold text-[#14213D]">EchoCity Platform</span>
            <span className="text-xs font-mono text-[#14213D]/60 mt-0.5">
              Powered by autonomous civic routing and Firestore decentralized consensus ledger.
            </span>
          </div>
          <div className="text-xs font-mono text-[#14213D]/50 flex flex-col sm:items-end">
            <span>© 2026 EchoCity. Open Source Public Project.</span>
            <span className="mt-0.5">Every report echoes until it is resolved.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
