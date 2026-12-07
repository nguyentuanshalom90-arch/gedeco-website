"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/vimigo-icon";
import { deleteProject, listProjects, saveProject } from "@/lib/dashboard/project-actions";
import type { ProjectInput, ProjectListItem } from "@/lib/dashboard/project-types";

const empty: ProjectInput = { id: null, title: "", slug: "", excerpt: "", content: "", imageUrl: "/assets/service-export.optimized.webp", imageAlt: "", imageCaption: "", status: "DRAFT", isFeatured: true, sortOrder: 0 };
const labels = { PUBLISHED: "Đã xuất bản", DRAFT: "Bản nháp", SCHEDULED: "Đã lên lịch" } as const;

export function ProjectManager() {
  const [rows, setRows] = useState<ProjectListItem[]>([]);
  const [draft, setDraft] = useState<ProjectInput>(empty);
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("projectQuery") || "";
  });
  const [filter, setFilter] = useState<"ALL" | ProjectInput["status"]>(() => {
    if (typeof window === "undefined") return "ALL";
    const value = new URLSearchParams(window.location.search).get("projectStatus");
    return value === "PUBLISHED" || value === "DRAFT" || value === "SCHEDULED" ? value : "ALL";
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { listProjects().then(setRows).catch((e) => setError(e instanceof Error ? e.message : "Không thể tải dự án.")).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("projectQuery", query);
    else url.searchParams.delete("projectQuery");
    if (filter !== "ALL") url.searchParams.set("projectStatus", filter);
    else url.searchParams.delete("projectStatus");
    window.history.replaceState({}, "", url);
  }, [query, filter]);
  const visible = useMemo(() => rows.filter((row) => (filter === "ALL" || row.status === filter) && `${row.title} ${row.slug}`.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi"))), [rows, filter, query]);
  const set = <K extends keyof ProjectInput>(key: K, value: ProjectInput[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const edit = (row?: ProjectListItem) => { setDraft(row ? { ...row } : empty); setMessage(""); setError(""); };
  async function persist(event?: React.FormEvent) { event?.preventDefault(); setSaving(true); setMessage(""); setError(""); const result = await saveProject(draft); if (!result.ok) setError(result.error); else { setRows((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)]); setDraft(result.project); setMessage("Đã lưu dự án và đồng bộ bản English tự động."); } setSaving(false); }
  async function remove(row: ProjectListItem) { if (!window.confirm(`Xóa dự án “${row.title}”?`)) return; setDeleting(row.id); const result = await deleteProject(row.id); setDeleting(null); if (!result.ok) setError(result.error); else { setRows((current) => current.filter((item) => item.id !== row.id)); setDraft(empty); setMessage("Đã xóa dự án."); } }
  return <section className="cms-posts product-manager">
    <div className="dashboard-view-head cms-title-row"><div><p className="eyebrow">QUẢN TRỊ NỘI DUNG</p><h1 className="disp">Dự án</h1><p>Quản lý nội dung, lịch xuất bản và các card dự án tại một nơi.</p></div></div>
    {(message || error) && <div className={`cms-notice ${error ? "error" : "success"}`}>{error || message}</div>}
    <div className="product-workspace has-editor">
      <section className="panel cms-list-panel product-list-panel">
        <div className="product-list-head"><div className="product-list-tools"><div className="cms-search"><Icon name="search" size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm tiêu đề hoặc đường dẫn dự án"/></div><select aria-label="Trạng thái dự án" className="product-status-filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="ALL">Mọi trạng thái</option><option value="PUBLISHED">Đã xuất bản</option><option value="DRAFT">Bản nháp</option><option value="SCHEDULED">Đã lên lịch</option></select><button type="button" className="btn btn-add-data" onClick={() => edit()}><Icon name="plus" size={15}/>Thêm dự án</button></div></div>
        <div className="product-bulk-bar"><span>{loading ? "Đang tải dự án…" : `${visible.length} dự án`}</span></div>
        {loading ? <p className="cms-empty">Đang tải dự án…</p> : visible.length ? <div className="cms-post-list">{visible.map((item) => <article key={item.id} className={`product-row post-product-row${draft.id === item.id ? " active" : ""}`}><div className="product-row-thumb">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : <Icon name="building" size={18}/>}</div><div className="product-row-info"><strong>{item.title}</strong><span>{labels[item.status]} · /du-an/{item.slug}</span></div><div className="product-row-actions"><button type="button" className="btn btn-ghost" onClick={() => edit(item)} disabled={Boolean(saving || deleting)} aria-label={`Sửa ${item.title}`} title="Sửa dự án"><Icon name="pencil" size={15}/></button>{item.status === "PUBLISHED" ? <a className="btn btn-ghost" href={`/du-an/${item.slug}`} target="_blank" rel="noreferrer" aria-label={`Xem ${item.title}`} title="Xem dự án"><Icon name="external" size={15}/></a> : null}<button type="button" className="btn btn-ghost cms-danger" onClick={() => void remove(item)} disabled={Boolean(saving || deleting)} aria-label={`Xóa ${item.title}`} title="Xóa dự án"><Icon name="trash" size={15}/></button></div></article>)}</div> : <p className="cms-empty">Chưa có dự án phù hợp.</p>}
      </section>
      <form className="cms-post-editor product-manager product-editor" onSubmit={(e) => void persist(e)}>
        <div className="cms-section-head product-editor-sticky-head"><div><p className="eyebrow">{draft.id ? "CHỈNH SỬA" : "TẠO MỚI"}</p><h2>{draft.title || "Dự án mới"}</h2></div><div className="product-editor-head-actions">{draft.status === "PUBLISHED" && draft.slug ? <a className="btn btn-ghost" href={`/du-an/${draft.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15}/>Xem</a> : <button className="btn btn-ghost" type="button" disabled><Icon name="external" size={15}/>Xem</button>}<button className="btn btn-primary product-editor-head-save" type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button></div></div>
        <div className="cms-editor-grid product-editor-columns"><main className="cms-editor-main product-editor-primary"><section className="panel cms-card site-content-form-grid"><label className="field site-content-full product-title-settings"><span>Tên dự án</span><input className="input" value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="Nhập tên dự án rõ ràng…" required/></label><label className="field"><span>Đường dẫn</span><input className="input" value={draft.slug} onChange={(e) => set("slug", e.target.value)} placeholder="tự tạo từ tiêu đề"/></label><div className="site-content-full post-short-excerpt"><label className="field"><span>Mô tả ngắn</span><textarea className="input" rows={4} value={draft.excerpt} onChange={(e) => set("excerpt", e.target.value)} placeholder="Tóm tắt dự án…"/></label></div><div className="site-content-full"><label className="field"><span>Nội dung chi tiết</span><textarea className="input" rows={12} value={draft.content} onChange={(e) => set("content", e.target.value)} placeholder="Soạn nội dung dự án…"/></label></div></section><div className="product-editor-save-actions product-editor-locale-save post-locale-save-vietnamese"><button className="btn btn-primary" type="submit" disabled={saving}><Icon name="check" size={16}/> {saving ? "Đang lưu…" : "Lưu dự án tiếng Việt"}</button></div></main><aside className="cms-editor-aside product-editor-media"><section className="panel cms-card"><h3>Xuất bản</h3><label className="field"><span>Trạng thái</span><select className="input" value={draft.status} onChange={(e) => set("status", e.target.value as ProjectInput["status"])}><option value="DRAFT">Bản nháp</option><option value="SCHEDULED">Lên lịch</option><option value="PUBLISHED">Xuất bản ngay</option></select></label><label className="cms-check"><input type="checkbox" checked={draft.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)}/> Dự án nổi bật</label><label className="field"><span>Thứ tự hiển thị</span><input className="input" type="number" value={draft.sortOrder} onChange={(e) => set("sortOrder", Number(e.target.value))}/></label></section><section className="panel cms-card"><div className="product-editor-media-head"><strong>Ảnh bìa</strong><span>Ảnh đại diện cho dự án</span></div><div className="product-editor-media-main"><img src={draft.imageUrl} alt={draft.imageAlt || ""} style={{width:"100%",aspectRatio:"1.91",objectFit:"cover",borderRadius:10}}/></div><div className="product-editor-media-fields"><label>URL ảnh<input className="input" value={draft.imageUrl} onChange={(e) => set("imageUrl", e.target.value)}/></label><label>Alt ảnh<input className="input" value={draft.imageAlt} onChange={(e) => set("imageAlt", e.target.value)}/></label><label>Chú thích ảnh<textarea className="input" rows={2} value={draft.imageCaption} onChange={(e) => set("imageCaption", e.target.value)}/></label></div></section></aside></div>
        {draft.id ? <button className="btn btn-ghost cms-danger" type="button" onClick={() => void remove(draft as ProjectListItem)} disabled={Boolean(saving || deleting)}><Icon name="trash" size={15}/> Xóa dự án</button> : null}
      </form>
    </div>
  </section>;
}
