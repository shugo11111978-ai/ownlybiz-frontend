// Shared neutral representation used before verified dashboard data is visible.
// No account data, destinations or interactive elements belong in this fragment.
export const WORKSPACE_LOADING_HTML = `<div class="ob-workspace-frame" data-ob-workspace-skeleton aria-hidden="true">
  <div class="ob-workspace-skeleton-sidebar">
    <strong class="ob-workspace-brand">Ownly<span>biz</span></strong>
    <div class="ob-workspace-skeleton-nav"><span></span><span></span><span></span><span></span><span></span><span></span></div>
    <div class="ob-workspace-skeleton-sidebar-foot"><span class="ob-workspace-skeleton-circle"></span><span class="ob-workspace-skeleton-line"></span></div>
  </div>
  <div class="ob-workspace-skeleton-content">
    <div class="ob-workspace-skeleton-topbar"><strong class="ob-workspace-brand ob-workspace-mobile-brand">Ownly<span>biz</span></strong><span class="ob-workspace-skeleton-line"></span><span class="ob-workspace-skeleton-circle"></span></div>
    <div class="ob-workspace-skeleton-main">
      <div class="ob-workspace-skeleton-heading"><span></span><span></span></div>
      <div class="ob-workspace-skeleton-cards"><div><span></span><span></span></div><div><span></span><span></span></div><div><span></span><span></span></div><div><span></span><span></span></div></div>
      <div class="ob-workspace-skeleton-body"><div class="ob-workspace-skeleton-panel"><span class="ob-workspace-skeleton-line"></span><div class="ob-workspace-skeleton-chart"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div></div><div class="ob-workspace-skeleton-panel ob-workspace-skeleton-list"><span class="ob-workspace-skeleton-line"></span><div><span></span><span></span></div><div><span></span><span></span></div><div><span></span><span></span></div></div></div>
    </div>
  </div>
</div>
<p class="ob-workspace-loading-status"><span aria-hidden="true"></span>Opening your workspace…</p>`;
