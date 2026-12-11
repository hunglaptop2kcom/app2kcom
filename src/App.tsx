/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Coffee } from 'lucide-react';
import { ErpProvider, useErpStore } from './store/useErpStore';
import { AuthProvider, useAuthStore } from './store/useAuthStore';
import { NavTab } from './types/erp';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ToastContainer } from './components/common/ToastContainer';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { Modal } from './components/common/Modal';
import { LoginGate } from './components/auth/LoginGate';
import { OverviewView } from './components/views/OverviewView';
import { PartsInventoryView } from './components/views/PartsInventoryView';
import { DeviceInventoryView } from './components/views/DeviceInventoryView';
import { PosView } from './components/views/PosView';
import { InboundView } from './components/views/InboundView';
import { RepairWorkflowView } from './components/views/RepairWorkflowView';
import { DiagnosticsView } from './components/views/DiagnosticsView';
import { CustomersView } from './components/views/CustomersView';
import { LoyalTechniciansView } from './components/views/LoyalTechniciansView';
import { WarrantyReturnsView } from './components/views/WarrantyReturnsView';
import { CustomerQrPortalView } from './components/views/CustomerQrPortalView';
import { ExpensesView } from './components/views/ExpensesView';
import { SystemViews } from './components/views/SystemViews';
import { TeamChatView } from './components/views/TeamChatView';
import { StaffManagementView } from './components/views/StaffManagementView';
import { MultiDeviceSyncView } from './components/views/MultiDeviceSyncView';
import { GoogleWorkspaceHubView } from './components/views/GoogleWorkspaceHubView';
import { QrGeneratorCenterView } from './components/views/QrGeneratorCenterView';
import { SalesQuotesView } from './components/views/SalesQuotesView';
import { SalesQuoteQrPortalView } from './components/views/SalesQuoteQrPortalView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { UpdateCenter } from './components/common/UpdateCenter';
import { formatVnd } from './utils/format';
import { RepairTicket } from './types/erp';
import {
  decodeInventoryQrSnapshot,
  decodeOrderQrSnapshot,
  decodeQrSnapshot,
  decodeSalesQuoteQrSnapshot,
  deviceToInventorySnapshot,
  orderToQrSnapshot,
  partToInventorySnapshot,
  QrInventorySnapshot,
  QrOrderDeliverySnapshot,
  QrSalesQuoteSnapshot,
  QrTicketSnapshot,
  ticketToSnapshot,
} from './utils/qrPayload';
import { isCompanyLunchBreakActive } from './utils/dispatchAndSchedule';
import { canAccessNavTab, getFirstAllowedTab, hasPermission } from './utils/permissions';

const AppShell: React.FC = () => {
  const { state, updateSettings } = useErpStore();
  const { currentUser, updatePresenceTab } = useAuthStore();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  const [quickRepairOpen, setQuickRepairOpen] = useState(false);
  const [quickPartOpen, setQuickPartOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [companyNameDraft, setCompanyNameDraft] = useState('');
  const [companySubtitleDraft, setCompanySubtitleDraft] = useState('Quản lý Bán lẻ & Sửa chữa');
  const [companyPhoneDraft, setCompanyPhoneDraft] = useState('');
  const [companyAddressDraft, setCompanyAddressDraft] = useState('');
  const [companySetupDismissed, setCompanySetupDismissed] = useState(false);

  const needsCompanySetup =
    !companySetupDismissed &&
    state.settings.companyConfigured === false &&
    Boolean(
      currentUser?.isPrimaryAdmin ||
        (currentUser && hasPermission(currentUser, 'tab:admin'))
    );
  const [qrViewSnapshot, setQrViewSnapshot] = useState<QrTicketSnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('tra-cuu');
    const encoded = params.get('d');
    if (encoded) {
      const decoded = decodeQrSnapshot(encoded);
      if (decoded) return decoded;
    }
    if (code) {
      return {
        code,
        cust: 'Khách hàng',
        phone: '',
        dev: 'Thiết bị đang tra cứu',
        color: '',
        sn: '',
        issue: '',
        tech: '',
        step: 1,
        outcome: 'active',
        quote: 0,
        paid: 0,
        wMonths: 1,
        qc: 0,
        parts: [],
        notes: '',
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        store: '2KCom',
        hotline: '0918 715 595',
        addr: 'Dĩ An, Bình Dương',
      };
    }
    return null;
  });

  const [qrOrderSnapshot, setQrOrderSnapshot] = useState<QrOrderDeliverySnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('tra-cuu-don');
    const encoded = params.get('d');
    if (code && encoded) {
      const decoded = decodeOrderQrSnapshot(encoded);
      if (decoded) return decoded;
    }
    if (code) {
      return {
        kind: 'order',
        code,
        orderType: 'pos',
        cust: 'Khách hàng',
        phone: '',
        items: [],
        total: 0,
        paid: 0,
        wMonths: 3,
        dType: 'delivery',
        dStatus: 'preparing',
        created: new Date().toISOString(),
        store: '2KCom',
        hotline: '0918 715 595',
        addr: 'Dĩ An, Bình Dương',
      };
    }
    return null;
  });

  const [qrInventorySnapshot, setQrInventorySnapshot] = useState<QrInventorySnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('tra-cuu-kho');
    const encoded = params.get('d');
    if (code && encoded) {
      const decoded = decodeInventoryQrSnapshot(encoded);
      if (decoded) return decoded;
    }
    if (code) {
      const itemType = params.get('t') === 'device' ? 'device' : 'part';
      return {
        kind: itemType,
        id: '',
        code,
        name: `Mặt hàng ${code}`,
        category: 'Kho hàng 2KCom',
        specs: 'Đang đồng bộ chi tiết tồn kho...',
        qty: 0,
        unit: itemType === 'device' ? 'Chiếc' : 'Cái',
        location: 'Kho chính',
        statusLabel: 'Đang tra cứu',
        costPrice: 0,
        retailPrice: 0,
        updatedAt: new Date().toISOString(),
        store: '2KCom',
        hotline: '0918 715 595',
      };
    }
    return null;
  });
  const [qrQuoteSnapshot] = useState<QrSalesQuoteSnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('bao-gia') ? decodeSalesQuoteQrSnapshot(params.get('d')) : null;
  });

  const resolvedQrSnapshot = useMemo(() => {
    if (!qrViewSnapshot) return null;
    const liveTicket = state.repairs.find(
      (r) => r.code.toLowerCase() === qrViewSnapshot.code.toLowerCase()
    );
    if (liveTicket) {
      return ticketToSnapshot(liveTicket, state.settings);
    }
    return qrViewSnapshot;
  }, [qrViewSnapshot, state.repairs, state.settings]);

  const resolvedOrderSnapshot = useMemo(() => {
    if (!qrOrderSnapshot) return null;
    const liveOrder = state.orders.find(
      (o) => o.code.toLowerCase() === qrOrderSnapshot.code.toLowerCase()
    );
    if (liveOrder) {
      return orderToQrSnapshot(liveOrder, state.settings);
    }
    return qrOrderSnapshot;
  }, [qrOrderSnapshot, state.orders, state.settings]);

  const resolvedInventorySnapshot = useMemo(() => {
    if (!qrInventorySnapshot) return null;
    if (qrInventorySnapshot.kind === 'device') {
      const liveDevice = state.devices.find(
        (d) =>
          (qrInventorySnapshot.id && d.id === qrInventorySnapshot.id) ||
          d.imeiOrSerial.toLowerCase() === qrInventorySnapshot.code.toLowerCase()
      );
      if (liveDevice) {
        return deviceToInventorySnapshot(liveDevice, state.settings);
      }
    } else {
      const livePart = state.parts.find(
        (p) =>
          (qrInventorySnapshot.id && p.id === qrInventorySnapshot.id) ||
          p.sku.toLowerCase() === qrInventorySnapshot.code.toLowerCase()
      );
      if (livePart) {
        return partToInventorySnapshot(livePart, state.settings);
      }
    }
    return qrInventorySnapshot;
  }, [qrInventorySnapshot, state.devices, state.parts, state.settings]);

  const handleOpenCustomerQrPreview = (ticket: RepairTicket) => {
    setQrViewSnapshot(ticketToSnapshot(ticket, state.settings));
  };

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    const t = window.setInterval(() => setClockTick(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    if (!canAccessNavTab(currentUser, activeTab)) {
      const fallback = getFirstAllowedTab(currentUser);
      setActiveTab(fallback);
      updatePresenceTab(fallback);
      return;
    }
    updatePresenceTab(activeTab);
  }, [currentUser, activeTab, updatePresenceTab]);

  const lunchStatus = useMemo(
    () => isCompanyLunchBreakActive(state.settings, new Date(clockTick)),
    [state.settings, clockTick]
  );

  const quickLookupResults = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return { devices: [], parts: [], repairs: [] };
    return {
      devices: state.devices
        .filter((d) =>
          `${d.brand} ${d.model} ${d.imeiOrSerial}`.toLowerCase().includes(q)
        )
        .slice(0, 5),
      parts: state.parts
        .filter((p) => `${p.sku} ${p.barcode} ${p.name}`.toLowerCase().includes(q))
        .slice(0, 5),
      repairs: state.repairs
        .filter((r) =>
          `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.imeiOrSn}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 5),
    };
  }, [state.devices, state.parts, state.repairs, lookupQuery]);

  const renderMainView = () => {
    switch (activeTab) {
      case 'overview':
        return (
          <OverviewView
            onNavigate={setActiveTab}
            onOpenNewRepair={() => {
              setActiveTab('repair-workflow');
              setQuickRepairOpen(true);
            }}
            onOpenNewPart={() => {
              setActiveTab('parts-inventory');
              setQuickPartOpen(true);
            }}
          />
        );
      case 'team-chat':
        return <TeamChatView onNavigate={setActiveTab} />;
      case 'inbound':
        return <InboundView />;
      case 'laptop-inventory':
        return (
          <DeviceInventoryView
            key="laptop"
            kind="laptop"
            onPreviewInventoryQr={setQrInventorySnapshot}
            onPreviewOrderQr={setQrOrderSnapshot}
          />
        );
      case 'pc-inventory':
        return (
          <DeviceInventoryView
            key="pc"
            kind="pc"
            onPreviewInventoryQr={setQrInventorySnapshot}
            onPreviewOrderQr={setQrOrderSnapshot}
          />
        );
      case 'printer-inventory':
        return (
          <DeviceInventoryView
            key="printer"
            kind="printer"
            onPreviewInventoryQr={setQrInventorySnapshot}
            onPreviewOrderQr={setQrOrderSnapshot}
          />
        );
      case 'camera-inventory':
        return (
          <DeviceInventoryView
            key="camera"
            kind="camera"
            onPreviewInventoryQr={setQrInventorySnapshot}
            onPreviewOrderQr={setQrOrderSnapshot}
          />
        );
      case 'warranty-returns':
        return <WarrantyReturnsView onPreviewCustomerQr={handleOpenCustomerQrPreview} />;
      case 'defective-liquidation':
        return (
          <DeviceInventoryView
            key="defective"
            kind="laptop"
            presetFilter="defective"
            onPreviewInventoryQr={setQrInventorySnapshot}
            onPreviewOrderQr={setQrOrderSnapshot}
          />
        );
      case 'pos':
        return <PosView key="pos" mode="pos" onPreviewOrderQr={setQrOrderSnapshot} />;
      case 'device-sales':
        return <PosView key="device-sales" mode="device-sales" onPreviewOrderQr={setQrOrderSnapshot} />;
      case 'parts-inventory':
        return (
          <PartsInventoryView
            key="parts-all"
            externalAddOpen={quickPartOpen}
            onCloseExternalAdd={() => setQuickPartOpen(false)}
            onPreviewInventoryQr={setQrInventorySnapshot}
          />
        );
      case 'repair-parts':
        return (
          <PartsInventoryView
            key="parts-low"
            defaultLowStockOnly
            externalAddOpen={quickPartOpen}
            onCloseExternalAdd={() => setQuickPartOpen(false)}
            onPreviewInventoryQr={setQrInventorySnapshot}
          />
        );
      case 'customers':
        return <CustomersView />;
      case 'quotes':
        return <SalesQuotesView />;
      case 'loyal-technicians':
        return <LoyalTechniciansView onNavigate={setActiveTab} />;
      case 'quick-repair':
        return (
          <RepairWorkflowView
            key="quick"
            mode="quick"
            onNavigate={setActiveTab}
            externalCreateOpen={quickRepairOpen}
            onCloseExternalCreate={() => setQuickRepairOpen(false)}
            onPreviewCustomerQr={handleOpenCustomerQrPreview}
          />
        );
      case 'repair-workflow':
        return (
          <RepairWorkflowView
            key="workflow"
            mode="workflow"
            onNavigate={setActiveTab}
            externalCreateOpen={quickRepairOpen}
            onCloseExternalCreate={() => setQuickRepairOpen(false)}
            onPreviewCustomerQr={handleOpenCustomerQrPreview}
          />
        );
      case 'repair-storage':
        return (
          <RepairWorkflowView
            key="storage"
            mode="storage"
            onNavigate={setActiveTab}
            externalCreateOpen={quickRepairOpen}
            onCloseExternalCreate={() => setQuickRepairOpen(false)}
            onPreviewCustomerQr={handleOpenCustomerQrPreview}
          />
        );
      case 'diagnostics':
        return <DiagnosticsView />;
      case 'repair-expenses':
        return <ExpensesView />;
      case 'qr-center':
        return (
          <QrGeneratorCenterView
            onPreviewCustomerQr={handleOpenCustomerQrPreview}
            onPreviewOrderQr={setQrOrderSnapshot}
            onPreviewInventoryQr={setQrInventorySnapshot}
          />
        );
      case 'staff':
        return <StaffManagementView onNavigate={setActiveTab} />;
      case 'device-sync':
        return <MultiDeviceSyncView />;
      case 'workspace-hub':
        return (
          <ErrorBoundary>
            <GoogleWorkspaceHubView />
          </ErrorBoundary>
        );
      case 'catalog-admin':
      case 'business-model':
      case 'reports':
      case 'activity-log':
      case 'system-admin':
        return (
          <ErrorBoundary>
            <SystemViews tab={activeTab} />
          </ErrorBoundary>
        );
    }
  };

  if (qrQuoteSnapshot) {
    return (
      <>
        <SalesQuoteQrPortalView snapshot={qrQuoteSnapshot} />
        <ToastContainer />
      </>
    );
  }

  if (resolvedQrSnapshot || resolvedOrderSnapshot || resolvedInventorySnapshot) {
    return (
      <>
        <CustomerQrPortalView
          snapshot={resolvedQrSnapshot}
          orderSnapshot={resolvedOrderSnapshot}
          inventorySnapshot={resolvedInventorySnapshot}
          onExitToAdmin={() => {
            setQrViewSnapshot(null);
            setQrOrderSnapshot(null);
            setQrInventorySnapshot(null);
            if (typeof window !== 'undefined' && window.location.search) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
        <ToastContainer />
      </>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginGate />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0a0e17] dark:bg-grid-tech text-slate-900 dark:text-[#e8edf5]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActiveTab}
          isDark={isDark}
          onToggleTheme={() => setIsDark((v) => !v)}
          onOpenQuickLookup={() => setLookupOpen(true)}
        />

        {lunchStatus.active && (
          <div className="border-b border-amber-500/40 bg-amber-500/12 px-4 lg:px-6 py-2 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <Coffee className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="font-semibold text-amber-300">
                Cả công ty đang nghỉ trưa
              </span>
              <span className="text-slate-300 truncate">
                · {lunchStatus.mode === 'manual' ? 'Đang bật nghỉ thủ công' : `Khung giờ ${lunchStatus.startTime} – ${lunchStatus.endTime}`} · {lunchStatus.note}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {state.settings.lunchBreakManualOff && (
                <button
                  type="button"
                  onClick={() => updateSettings({ lunchBreakManualOff: false })}
                  className="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                >
                  Kết thúc nghỉ trưa
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('staff')}
                className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/15 whitespace-nowrap"
              >
                Cài đặt giờ nghỉ
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {renderMainView()}
        </main>
      </div>

      {/* Global Quick Lookup Modal */}
      <Modal
        open={lookupOpen}
        onClose={() => setLookupOpen(false)}
        title="Tra cứu nhanh toàn hệ thống"
        subtitle="Tìm kiếm tức thì theo IMEI, Serial, SKU, Mã phiếu SC-..., hoặc tên khách hàng"
        maxWidth="xl"
      >
        <div className="space-y-4 text-xs">
          <input
            type="text"
            autoFocus
            value={lookupQuery}
            onChange={(e) => setLookupQuery(e.target.value)}
            placeholder="Nhập từ khoá tìm kiếm..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-amber-500 focus:outline-none"
          />

          {lookupQuery.trim() && (
            <div className="space-y-3 max-h-[380px] overflow-y-auto">
              {quickLookupResults.repairs.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-amber-400">Phiếu sửa chữa</div>
                  {quickLookupResults.repairs.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('repair-workflow');
                        setLookupOpen(false);
                      }}
                      className="w-full flex justify-between items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:border-amber-500"
                    >
                      <span>
                        <strong className="font-mono text-amber-400">{r.code}</strong> · {r.deviceName} ({r.customerName})
                      </span>
                      <span className="font-mono">{formatVnd(r.quotedPrice)}</span>
                    </button>
                  ))}
                </div>
              )}

              {quickLookupResults.parts.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-sky-400">Phụ kiện &amp; Linh kiện</div>
                  {quickLookupResults.parts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('parts-inventory');
                        setLookupOpen(false);
                      }}
                      className="w-full flex justify-between items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:border-amber-500"
                    >
                      <span>
                        <strong className="font-mono">{p.sku}</strong> · {p.name}
                      </span>
                      <span className="font-mono text-emerald-400">
                        Tồn: {p.qty} · {formatVnd(p.retailPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {quickLookupResults.devices.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-emerald-400">Laptop / PC / Máy in / Camera</div>
                  {quickLookupResults.devices.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(
                          d.kind === 'laptop'
                            ? 'laptop-inventory'
                            : d.kind === 'pc'
                            ? 'pc-inventory'
                            : d.kind === 'printer'
                            ? 'printer-inventory'
                            : 'camera-inventory'
                        );
                        setLookupOpen(false);
                      }}
                      className="w-full flex justify-between items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:border-amber-500"
                    >
                      <span>
                        <strong>{d.brand} {d.model}</strong> · SN: <span className="font-mono">{d.imeiOrSerial}</span>
                      </span>
                      <span className="font-mono text-emerald-400">{formatVnd(d.retailPrice)}</span>
                    </button>
                  ))}
                </div>
              )}

              {quickLookupResults.repairs.length === 0 &&
                quickLookupResults.parts.length === 0 &&
                quickLookupResults.devices.length === 0 && (
                  <p className="text-center text-slate-400 py-4">Không tìm thấy kết quả phù hợp.</p>
                )}
            </div>
          )}
        </div>
      </Modal>

      {/* First-Run Company Name Setup Modal (2KCom ERP) */}
      <Modal
        open={needsCompanySetup}
        onClose={() => setCompanySetupDismissed(true)}
        title="Thiết lập Tên Công Ty lần đầu — Phần mềm 2KCom ERP"
        subtitle="2KCom ERP là tên phần mềm. Vui lòng nhập tên công ty / cửa hàng của bạn để hiển thị trên hệ thống và phiếu in."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!companyNameDraft.trim()) return;
            updateSettings({
              storeName: companyNameDraft.trim(),
              subtitle: companySubtitleDraft.trim() || 'Quản lý Bán lẻ & Sửa chữa',
              phone: companyPhoneDraft.trim() || state.settings.phone,
              address: companyAddressDraft.trim() || state.settings.address,
              companyConfigured: true,
            });
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Tên công ty / Cửa hàng *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={companyNameDraft}
              onChange={(e) => setCompanyNameDraft(e.target.value)}
              placeholder="VD: Công ty TNHH Tin Học ABC"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Mô tả / Ngành nghề
            </label>
            <input
              type="text"
              value={companySubtitleDraft}
              onChange={(e) => setCompanySubtitleDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Số điện thoại / Hotline
              </label>
              <input
                type="text"
                value={companyPhoneDraft}
                onChange={(e) => setCompanyPhoneDraft(e.target.value)}
                placeholder={state.settings.phone}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Địa chỉ
              </label>
              <input
                type="text"
                value={companyAddressDraft}
                onChange={(e) => setCompanyAddressDraft(e.target.value)}
                placeholder={state.settings.address}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCompanySetupDismissed(true)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
            >
              Để sau
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-bold text-slate-950 hover:bg-amber-400"
            >
              Lưu tên công ty &amp; Bắt đầu
            </button>
          </div>
        </form>
      </Modal>

      {/* Help Modal */}
      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Hướng dẫn sử dụng & Đóng gói Web App"
        maxWidth="lg"
      >
        <div className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <p>
            <strong>1. Quản lý kho &amp; cảnh báo tồn:</strong> Trong mục <em>Kho Phụ kiện &amp; Linh kiện</em>, bạn có thể lọc nhanh theo thư mục dòng máy (DELL, HP, ASUS, MacBook...), nhập/xuất tệp CSV và bấm <em>+ Nhập</em> để bổ sung hàng ngay lập tức.
          </p>
          <p>
            <strong>2. Quy trình sửa chữa 6 bước:</strong> Mỗi phiếu sửa cho phép gắn linh kiện từ kho (tự động trừ tồn), chấm điểm QC 11 tiêu chí, thu tiền bàn giao, kích hoạt bảo hành và in biên nhận.
          </p>
          <p>
            <strong>3. Đóng gói như ứng dụng độc lập (PWA):</strong> Ứng dụng đã tích hợp Manifest &amp; Service Worker chạy ngoại tuyến. Bạn có thể bấm nút <em>Cài đặt Web App / Đóng gói Web App</em> ở góc trên hoặc thanh bên để cài vào màn hình chính trên Windows, macOS, Android và iOS.
          </p>
          <p>
            <strong>4. Sao lưu dữ liệu:</strong> Vào mục <em>Hệ thống &rarr; Quản trị &amp; Sao lưu</em> để tải xuống tệp JSON sao lưu hoặc khôi phục bất kỳ lúc nào.
          </p>
        </div>
      </Modal>

      <ToastContainer />
      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <TenantErpShell />
      <UpdateCenter />
    </AuthProvider>
  );
}

const TenantErpShell: React.FC = () => {
  const { storeId } = useAuthStore();
  return (
    <ErpProvider key={storeId}>
      <AppShell />
    </ErpProvider>
  );
};
