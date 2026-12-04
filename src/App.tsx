import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { I18nProvider } from './contexts/I18nContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { StoreProvider } from './contexts/StoreContext';
import { OfflineProvider } from './contexts/OfflineContext';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { POSPage } from './pages/POSPage';
import { SalesReturnsPage } from './pages/SalesReturnsPage';
import { ProductsPage } from './pages/ProductsPage';
import { InventoryPage } from './pages/InventoryPage';
import { TransfersPage } from './pages/TransfersPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { CustomersSuppliersPage } from './pages/CustomersSuppliersPage';
import { WarrantiesPage } from './pages/WarrantiesPage';
import { RepairsPage } from './pages/RepairsPage';
import { UsedBuybacksPage } from './pages/UsedBuybacksPage';
import { CashRegisterPage } from './pages/CashRegisterPage';
import { RepairTrackPage } from './pages/RepairTrackPage';
import { LoyaltyCheckPage } from './pages/LoyaltyCheckPage';
import { PublicCatalogPage } from './pages/PublicCatalogPage';
import { OnlineOrdersPage } from './pages/OnlineOrdersPage';
import { FinancialsPage } from './pages/FinancialsPage';
import { ReportsPage } from './pages/ReportsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';

const AppRoutes: React.FC = () => {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading PhoneManager Pro...
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/track" element={<RepairTrackPage />} />
        <Route path="/track/:ticketNumber" element={<RepairTrackPage />} />
        <Route path="/loyalty" element={<LoyaltyCheckPage />} />
        <Route path="/catalog" element={<PublicCatalogPage />} />
        <Route path="/shop" element={<PublicCatalogPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <StoreProvider>
      <OfflineProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/pos" element={<POSPage />} />
            <Route path="/sales-returns" element={<SalesReturnsPage />} />
            <Route path="/orders" element={<OnlineOrdersPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/transfers" element={<TransfersPage />} />
            <Route path="/purchases" element={<PurchasesPage />} />
            <Route path="/customers-suppliers" element={<CustomersSuppliersPage />} />
            <Route path="/repairs" element={<RepairsPage />} />
            <Route path="/used-buybacks" element={<UsedBuybacksPage />} />
            <Route path="/warranties" element={<WarrantiesPage />} />
            <Route path="/track" element={<RepairTrackPage />} />
            <Route path="/track/:ticketNumber" element={<RepairTrackPage />} />
        <Route path="/loyalty" element={<LoyaltyCheckPage />} />
        <Route path="/catalog" element={<PublicCatalogPage />} />
        <Route path="/shop" element={<PublicCatalogPage />} />
            <Route path="/cash-register" element={<CashRegisterPage />} />
            <Route path="/financials" element={<FinancialsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </OfflineProvider>
    </StoreProvider>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
