"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Calendar } from "react-date-range";
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";
import { th } from "date-fns/locale";
import { Ban, Building2, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Clock3, FileWarning, LoaderCircle, RefreshCw, Save, Truck, Undo2, X } from "lucide-react";
const API_BASE = "http://192.168.158.210/api_new_truck/api";
const FLOW_API_URL = `${API_BASE}/flow_data_get.php`;
const FLOW_UPDATE_API_URL = `${API_BASE}/flow_data_update.php`;
const FLOW_ROLLBACK_API_URL = `${API_BASE}/flow_data_rollback.php`;
const VEHICLE_WAREHOUSE_INFO_API_URL = `${API_BASE}/sve_info_caradd.php?action=driver_company`;
type Id = string | number;
interface FlowAssessmentModalProps {
  open: boolean; requestId: Id | null; vehicleNo: Id | null;
  documentNo?: string;
  vehicles?: Target[];
  unitCode?: string | null;
  documentMode?: boolean; referenceVehicleNo?: Id | null;
  replacedOldLicenses?: string[]; onClose: () => void;
}
type MemoFileKey = "number_fbp" | "number_tis" | "number_til" | "number_ask" | "number_kleasing" | "number_ttb" | "number_thaiolix";
type ExtraKey = MemoFileKey | `date_${MemoFileKey}` | "warehouse_plan_date" | "remark" | "car_model" | "car_brand" | "supplier_alloc" | "car_chassis" | "car_engine" | "car_license" | "car_province" | "driver_name" | "driver_phone" | "supplier_id" | "supplier_name";
type VehicleExtraForm = Record<ExtraKey, string>;
type ExtraInfo = Partial<Record<ExtraKey | "number_feb" | "date_number_feb", string | null>>;
interface VehicleWarehouseInfoData extends ExtraInfo { warehouse_id?: Id | null; company_id?: Id | null; company_name?: string | null; id?: Id; request_id?: Id; unit_code?: Id | null; vehicle_no?: Id; }
interface RequestVehicleDetail extends ExtraInfo {
  unit_code?: string | null;
  id?: Id; license?: string | null; province?: string | null; truck_type?: string | null;
  company_id?: Id | null; company_name?: string | null;
  license_replace?: string | null; province_replace?: string | null;
  truck_type_replace?: string | null; company_name_replace?: string | null;
  warehouse_info?: VehicleWarehouseInfoData | null;
}
interface RequestInfo {
  id: Id; running_doc?: string; dc_type?: string; dc_code?: string; fleet_type?: string; fleet_truck_type?: string;
  qty?: Id; usage_date?: string; usage_end_date?: string | null; request_date?: string; request_by?: string; approved_by?: string | null;
  company_id?: Id | null; company_name?: string | null; approved_company_id?: Id | null;
  approved_qty?: Id | null; approved_company_name?: string | null; approved_truck_type?: string | null;
  workload?: Id; truckturn?: Id; remark?: string; status?: string;
  details?: RequestVehicleDetail[]; vehicle_warehouse_info?: VehicleWarehouseInfoData[];
}
interface CarItem extends ExtraInfo {
  vehicle_no: Id; unit_code?: string | null; license: string; province?: string; truck_type?: string;
  company_master_code?: Id | null; company_master_name?: string | null; company_rating?: string | null;
  company_id?: Id | null; company_name?: string | null; detail_id?: string | null;
  warehouse_info?: VehicleWarehouseInfoData | null;
}
interface StepItem { id: Id; process: string; detail: string | null; process_level: Id; sla?: Id | null; }
interface FlowItem {
  id: Id; request_id: Id; process_id: Id; vehicle_no: Id; unit_code?: Id | null;
  str_date: string | null; end_date: string | null; sla: Id | null; license?: string;
  created_by?: string | null; updated_by?: string | null; created_at?: string | null; updated_at?: string | null;
  request_truck_detail_id?: Id | null;
  remark?: string | null;
}
interface DisplayFlowRow extends FlowItem { process: string; detail: string | null; process_level: string; target_sla: Id | null; }
interface FlowResponseData { request: RequestInfo; steps: StepItem[]; cars: CarItem[]; flow_data: FlowItem[]; is_initialized: boolean; }
interface ApiResponse extends Partial<FlowResponseData> { status?: string; message?: string; data?: FlowResponseData; }
interface ActionResponse {
  status?: string; message?: string;
  data?: { id?: Id; file_name?: string; file_url?: string | null };
}
interface FlowLoadResult { car: CarItem | undefined; initialized: boolean; flowCount: number; }
type FlowDateField = "str_date" | "end_date";
interface FlowDraft { str_date: string; end_date: string; remark: string; }
interface CalendarPosition { top: number; left: number; }
type Picker = { kind: "flow"; flowId: string; field: FlowDateField; position: CalendarPosition } | { kind: "warehouse"; position: CalendarPosition };
const key = (value: unknown) => String(value ?? "").trim();
const same = (a: unknown, b: unknown) => key(a) === key(b);
function documentActionKind(flow: Pick<DisplayFlowRow, "process" | "process_level">) {
  const name = key(flow.process).replace(/\s+/g, "");
  if (name === "ยกเลิกหนังสือ") return "cancel";
  if (name === "หนังสือหมดอายุ") return "expire";
  if (!name && Number(flow.process_level) === 9) return "cancel";
  if (!name && Number(flow.process_level) === 10) return "expire";
  return null;
}
const hasDate = (flow?: FlowItem | null) => Boolean(flow?.str_date || flow?.end_date);
const hasId = (value: unknown) => key(value) !== "";
const emptyData: FlowResponseData = { request: { id: "" }, steps: [], cars: [], flow_data: [], is_initialized: false };
const MEMO_FIELDS: { key: MemoFileKey; dateKey: `date_${MemoFileKey}`; label: string }[] = [
  { key: "number_fbp", dateKey: "date_number_fbp", label: "เลขบันทึกแจ้ง FBP" },
  { key: "number_tis", dateKey: "date_number_tis", label: "เลขบันทึกแจ้ง TIS" },
  { key: "number_til", dateKey: "date_number_til", label: "เลขบันทึกแจ้ง TIL" },
  { key: "number_ask", dateKey: "date_number_ask", label: "เลขบันทึกแจ้ง ASK" },
  { key: "number_kleasing", dateKey: "date_number_kleasing", label: "เลขบันทึกแจ้ง Kleasing" },
  { key: "number_ttb", dateKey: "date_number_ttb", label: "เลขบันทึกแจ้ง TTB" },
  { key: "number_thaiolix", dateKey: "date_number_thaiolix", label: "เลขบันทึกแจ้ง THAIOLIX" },
];
const VEHICLE_FIELDS: { key: ExtraKey; label: string }[] = [
  { key: "warehouse_plan_date", label: "แผนวันที่จะเข้าคลังได้" }, { key: "car_model", label: "รุ่น" },
  { key: "car_brand", label: "ยี่ห้อ" }, { key: "supplier_alloc", label: "จัดสรรผู้ผลิต" },
  { key: "car_chassis", label: "เลขที่ตัวถัง" }, { key: "car_engine", label: "เลขที่เครื่อง" },
  { key: "car_license", label: "ทะเบียนรถ" }, { key: "car_province", label: "จังหวัด" },
];
const emptyVehicleExtraForm = Object.fromEntries([
  ...VEHICLE_FIELDS.map(f => [f.key, ""]), ["remark", ""],
  ["driver_name",""], ["driver_phone",""], ["supplier_id",""], ["supplier_name",""],
  ...MEMO_FIELDS.flatMap(f => [[f.key, ""], [f.dateKey, ""]]),
]) as VehicleExtraForm;
function dateInput(value?: string | null) { const v = key(value).split(/[ T]/)[0]; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""; }
function toFlowDraft(flow: FlowItem): FlowDraft {
  return { str_date: dateInput(flow.str_date), end_date: dateInput(flow.end_date), remark: flow.remark ?? "" };
}
function formatDate(value?: string | null) { const v = dateInput(value); return v ? v.split("-").reverse().join("/") : value || "-"; }
function formatDateTime(value?: string | null) { return value ? `${formatDate(value)} ${key(value).split(/[ T]/)[1]?.slice(0, 8) || ""}`.trim() : "-"; }
function formatNumber(value?: Id | null) { return value == null || value === "" ? "-" : Number.isFinite(Number(value)) ? Number(value).toLocaleString("en-US") : String(value); }
function toDateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function parseDate(value?: string) { return value ? new Date(`${value}T00:00:00`) : new Date(); }
function dayNumber(value: string) { const [y, m, d] = value.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; }
function calculateSla(start: string, end: string) { return start && end && end >= start ? dayNumber(end) - dayNumber(start) + 1 : 0; }
function dueDate(start: string, days: number) { if (!start || days <= 0) return ""; const d = parseDate(start); d.setDate(d.getDate() + days - 1); return toDateKey(d); }
function remaining(value?: string | null) { const d = dateInput(value); if (!d) return "ไม่ระบุวันที่"; const n = dayNumber(d) - dayNumber(toDateKey(new Date())); return n > 0 ? `เหลืออีก ${n} วัน` : n === 0 ? "ถึงกำหนดวันนี้" : `เกินกำหนดแล้ว ${Math.abs(n)} วัน`; }
function toExtra(info?: ExtraInfo | null): VehicleExtraForm {
  const form = { ...emptyVehicleExtraForm };
  for (const name of Object.keys(form) as ExtraKey[]) {
    const value = key(info?.[name]);
    form[name] = name.startsWith("date_") || name === "warehouse_plan_date" ? dateInput(value) : value;
  }
  form.number_fbp ||= info?.number_feb || "";
  form.date_number_fbp ||= dateInput(info?.date_number_feb);
  return form;
}
function matchesCar(flow: FlowItem, car: CarItem) {
  return hasId(flow.unit_code) && hasId(car.unit_code)
    ? same(flow.unit_code, car.unit_code) : same(flow.vehicle_no, car.vehicle_no);
}
function normalizeApiData(result: ApiResponse): FlowResponseData {
  const source = result.data ?? result;
  if (!source.request) throw new Error("รูปแบบข้อมูลจาก API ไม่ถูกต้อง");
  const request = source.request, details = request.details || [], warehouses = request.vehicle_warehouse_info || [];
  const sourceCars: CarItem[] = source.cars?.length ? source.cars : details.map((d, i) => ({
    unit_code: d.unit_code || key(d.warehouse_info?.unit_code), vehicle_no: d.warehouse_info?.vehicle_no ?? i + 1, detail_id: d.id == null ? null : String(d.id),
    license: d.license_replace || d.license || "-", province: d.province_replace || d.province || "-",
    truck_type: d.truck_type_replace || d.truck_type || "-", company_id: d.company_id, company_name: d.company_name,
  }));
  const cars = sourceCars.map(car => {
    const detail = details.find(d => d.id != null && same(d.id, car.detail_id)) || details.find(d => hasId(car.unit_code) && same(d.unit_code,car.unit_code));
    const warehouse = car.warehouse_info || detail?.warehouse_info || warehouses.find(w => hasId(w.unit_code) ? same(w.unit_code, car.unit_code) : same(w.vehicle_no, car.vehicle_no));
    const merged = { ...car, company_id: car.company_id ?? detail?.company_id, company_name: car.company_name ?? detail?.company_name, warehouse_info: warehouse };
    for (const name of Object.keys(emptyVehicleExtraForm) as ExtraKey[]) merged[name] = warehouse?.[name] ?? detail?.[name] ?? car[name] ?? null;
    merged.number_fbp = warehouse?.number_fbp ?? warehouse?.number_feb ?? car.number_fbp ?? null;
    merged.date_number_fbp = warehouse?.date_number_fbp ?? warehouse?.date_number_feb ?? car.date_number_fbp ?? null;
    return merged;
  });
  return { request, cars, steps: source.steps || [], flow_data: source.flow_data || [], is_initialized: source.is_initialized === true };
}
function getUserInfo(): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem("user_info") || localStorage.getItem("user") || localStorage.getItem("userInfo") || "{}"); } catch { return {}; }
}
function getCreatedBy() { const u = getUserInfo(); return [u.name, u.surname].map(key).filter(Boolean).join(" "); }
function getDepartment() { const u = getUserInfo(); return key(u.department || u.DEPARTMENT || u.department_name || u.DEPARTMENT_NAME).toUpperCase(); }
function canManageDocuments() { const department = getDepartment(); return Boolean(department) && department !== "FBP" && department !== "KA"; }
function canEditProcessLevel(level: Id) {
  const department = getDepartment(), processLevel = Number(level);
  if (!department || !Number.isInteger(processLevel) || processLevel < 1 || processLevel > 10) return false;
  if (department === "FBP") return processLevel === 7;
  if (department === "KA") return processLevel === 8;
  return true;
}
function calendarPosition(target: HTMLElement): CalendarPosition {
  const r = target.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24), h = Math.min(470, window.innerHeight - 24);
  const above = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
  return { top: Math.max(12, Math.min(above ? r.top - h - 8 : r.bottom + 8, window.innerHeight - h - 12)), left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) };
}
async function readResponse<T extends { status?: string; message?: string }>(response: Response): Promise<T> {
  let result: T;
  try { result = JSON.parse(await response.text()) as T; } catch { throw new Error(`API ไม่ได้ส่ง JSON (${response.status})`); }
  if (!response.ok || result.status === "error") throw new Error(result.message || `ดำเนินการไม่สำเร็จ (${response.status})`);
  return result;
}
async function postAction(url: string, payload: unknown) {
  const result = await readResponse<ActionResponse>(await fetch(url, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(payload) }));
  if (result.status !== "success") throw new Error(result.message || "API ไม่ยืนยันผลสำเร็จ");
  return result;
}
const buttonBase = "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
const inputClass = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-100";
interface CompanyAttachment {
  attachment_id: string | number;
  approval_detail_id: string | number;
  document_no: string;
  file_name: string;
  company_id?: string | number | null;
  company_name?: string | null;
}
type Supplier = { id: string; name: string };
type Target = { ordinal?: Id | null; requestId: string; unitCode: string; driver_name: string; driver_phone: string; car_license: string };
type Catalog = { options: Supplier[]; state: "loading" | "ready" | "error" };
function parseSuppliers(raw: unknown): Supplier[] {
  const obj = raw as Record<string, unknown> | null;
  if (obj?.success === false || obj?.status === "error") throw Error();
  const rows = [raw, obj?.data, obj?.suppliers, obj?.results, obj?.items, obj?.rows,
    (obj?.data as {suppliers?:unknown})?.suppliers].find(Array.isArray);
  if (!Array.isArray(rows)) throw Error();
  const items = new Map<string, Supplier>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = Object.fromEntries(Object.entries(row).map(([k,v]) => [k.toLowerCase(),key(v)]));
    const id = r.company_id || r.supplier_id || r.code || r.id;
    if (id && !items.has(id)) items.set(id, {id, name:r.only_company_name || r.company_name || r.supplier_name || r.name || id});
  }
  if (rows.length && !items.size) throw Error();
  return Array.from(items.values()).sort((a,b)=>a.name.localeCompare(b.name,"th"));
}

type BatchRow = { ordinal?: Id | null;name:string; id:string; grade:string; available:boolean; canSave:boolean; pending:boolean; failed:boolean};
type BatchControl = { assign:(id:string)=>void; save:()=>Promise<boolean> };
type ControlMap = Map<string,BatchControl>;
// Display only. Keep request_id, vehicle_no and unit_code unchanged for API calls.
function displayOrdinal(code: unknown, ordinal?: Id | null, fallback?: number): string {
  const raw = key(code);
  const suffix = raw.match(/(?:^|-)N?(\d+)$/i);
  for (const value of [suffix?.[1], ordinal, fallback]) {
    const n = Number(value);
    if (Number.isSafeInteger(n) && n > 0) return String(n);
  }
  return "–";
}
const carKey=(c:Target)=>JSON.stringify([c.requestId,c.unitCode]);
function groupsFor(cars:Target[],rows:Record<string,BatchRow>){
  const counts = new Map<string,number>();
  cars.forEach(c=>counts.set(carKey(c),(counts.get(carKey(c))??0)+1));
  return cars.map((car,index)=>{
    const id=carKey(car), row=rows[id];
    const unique=!!car.requestId && !!car.unitCode && counts.get(id)===1;
    return {car,index,id,row,available:unique && !!row?.available};
  });
}
export default function FlowSupplementModal(props: FlowAssessmentModalProps) {
  const {open,onClose,documentMode,vehicles} = props;
  const [catalog,setCatalog] = useState<Catalog>({options:[],state:"loading"});
  const [retry,setRetry] = useState(0);
  const controls=useRef<ControlMap>(new Map());
  const [rows,setRows]=useState<Record<string,BatchRow>>({});
  const [picked,pick]=useState<string[]>([]);
  const [spanText,setSpanText]=useState("");
  const [batchId,choose]=useState("");
  const [sending,setSending]=useState(false);
  const [notice,notify]=useState("");
  const [choice,setChoice] = useState<number | null>(null);
  const [summaryHost,setSummaryHost] = useState<HTMLDivElement | null>(null);
  const lock = useRef(new Set<string>());
  const [loaded,setLoaded]=useState<Target[] | null>(null);
  const [loadError,setLoadError]=useState("");
  const requestKey=key(props.requestId);
  const needsList=!!(open && documentMode && !vehicles);
  useEffect(()=>{
    if(!needsList)return;
    const controller=new AbortController();
    setLoaded(null);
    setLoadError("");
    void (async()=>{
      try{
        if(!requestKey)throw Error("ไม่พบรหัสคำขอ");
        const response=await fetch(FLOW_API_URL+"?"+new URLSearchParams({request_id:requestKey}),{signal:controller.signal,cache:"no-store"});
        const data=normalizeApiData(await readResponse<ApiResponse>(response));
        if(!same(data.request.id,requestKey))throw Error("ข้อมูลไม่ตรงกับคำขอ");
        if(!controller.signal.aborted)setLoaded(data.cars.map(car=>({
          requestId:requestKey, ordinal:car.vehicle_no, unitCode:key(car.unit_code), driver_name:key(car.driver_name),
          car_license:key(car.car_license), driver_phone:key(car.driver_phone)
        })));
      }catch(e){if(!controller.signal.aborted)setLoadError(e instanceof Error?e.message:"โหลดรถไม่สำเร็จ")}
    })();
    return ()=>controller.abort();
  },[needsList,requestKey]);
  useEffect(()=>{
    if (!open) return;
    const controller = new AbortController();
    setCatalog({options:[],state:"loading"});
    void fetch(`${API_BASE}/suppliers.php`,{cache:"no-store",signal:controller.signal})
      .then(async res=>{if(!res.ok)throw Error(); return parseSuppliers(await res.json())})
      .then(options=>{if(!controller.signal.aborted)setCatalog({options,state:"ready"})})
      .catch(()=>{if(!controller.signal.aborted)setCatalog({options:[],state:"error"})});
    return ()=>controller.abort();
  },[open,retry]);
  useEffect(()=>{
    if(!open)return;
    const prev=document.body.style.overflow;
    document.body.style.overflow="hidden";
    function escape(e:KeyboardEvent){if(e.key==="Escape" && !lock.current.size && (!Object.values(rows).some(r=>r.pending) || window.confirm("ยังมีผู้ให้บริการที่ไม่ได้บันทึก ปิดหน้าต่างหรือไม่?"))) onClose()}
    window.addEventListener("keydown",escape);
    return ()=>{document.body.style.overflow=prev;window.removeEventListener("keydown",escape)};
  },[open,onClose,rows]);
  if (!open) return null;
  const cars: Target[] = vehicles ?? (documentMode ? loaded ?? [] : [{requestId:key(props.requestId),unitCode:key(props.unitCode ?? props.vehicleNo),driver_name:"",driver_phone:"",car_license:""}]);
  const carNumber = (car: Target, index: number) => displayOrdinal(
    car.unitCode, car.ordinal ?? rows[carKey(car)]?.ordinal ?? props.referenceVehicleNo,
    cars.length > 1 ? index+1 : undefined
  );
  const list=groupsFor(cars,rows);
  const targets=list.filter(x=>x.available && picked.includes(x.id));
  const pending=list.filter(x=>x.row?.pending);
  const canSend=pending.length>0 && pending.every(x=>x.available && x.row.canSave);
  const readyCars=list.filter(x=>x.available);
  const unassigned=readyCars.filter(x=>!x.row.id);
  const review=new Map<string,{name:string;numbers:string[]}>();
  for(const x of pending){
    const group=review.get(x.row.id) ?? {name:x.row.name || "ลบผู้ให้บริการ",numbers:[] as string[]};
    group.numbers.push(carNumber(x.car,x.index));
    review.set(x.row.id,group);
  }
  function selectCars(ids:string[]){
    pick(ids);
    setSpanText("");
    notify("");
  }
  function selectRange(){
    const parts=spanText.split(",").map(part=>part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/));
    const ids=new Set<string>();
    for(const part of parts){
      const start=Number(part?.[1]), end=Number(part?.[2] ?? start);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start){
        notify("กรอกเลขคัน เช่น 1-3 หรือ 1, 3, 5");
        return;
      }
      const matches=readyCars.filter(x=>{
        const n=Number(carNumber(x.car,x.index));
        return n>=start && n<=end;
      });
      const ordinals=new Set(matches.map(x=>carNumber(x.car,x.index)));
      if(matches.length!==end-start+1 || ordinals.size!==matches.length){
        notify("ช่วงนี้มีเลขคันซ้ำ ไม่พบรถ หรือรถยังไม่พร้อม กรุณาตรวจรายการ");
        return;
      }
      matches.forEach(x=>ids.add(x.id));
    }
    selectCars([...ids]);
  }
  function assignGroup(){
    if(!batchId || !targets.length || sending || spanText.trim())return;
    for(const x of targets)controls.current.get(x.id)?.assign(batchId);
    pick([]);choose("");notify("");
  }
  async function saveGroup(){
    if(!canSend || lock.current.size || sending)return;
    const lines=pending.map(x=>`คันที่ ${carNumber(x.car,x.index)} · ${x.row.name} · คะแนน ${x.row.grade}`);
    if(!window.confirm(["บันทึกข้อมูลรถและผู้ให้บริการ รวมถึงข้อมูลที่แก้ไขไว้ในคันต่อไปนี้?",...lines].join("\n")))return;
    lock.current.add("batch");setSending(true);
    const failed:string[]=[];
    try{
      for(const [i,x] of pending.entries()){
        notify(`กำลังบันทึก ${i+1}/${pending.length} คัน`);
        const ok=await controls.current.get(x.id)?.save();
        if(!ok)failed.push(carNumber(x.car,x.index));
      }
      notify(`ยืนยันผลแล้ว ${pending.length-failed.length}/${pending.length} คัน`+(failed.length?" · ตรวจสอบคันที่ "+failed.join(", "):""));
    } finally {lock.current.delete("batch");setSending(false)}
  }
  const close=()=>{if(!lock.current.size && (!pending.length || window.confirm("ยังมีผู้ให้บริการที่ไม่ได้บันทึก ปิดหน้าต่างหรือไม่?")))onClose()};
  const summaryIndex = cars.findIndex(car=>car.requestId && car.unitCode);
  const active = choice !== null && cars[choice] ? choice : Math.max(0,summaryIndex);
  return <div role="dialog" aria-modal="true" aria-label="ประเมินรถ" className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-2 sm:p-5">
    <style>{`.fv{font:14px/1.5 "Noto Sans Thai",Tahoma,sans-serif;color:#20354c;background:#f4f7fb;border-radius:16px;overflow:hidden;width:100%;max-width:940px;margin:auto}
.fv *{box-sizing:border-box}
.fv button,.fv input,.fv select{font:inherit}
.fv button,.fv summary{cursor:pointer}
.fv .top,.fv .top h2,.fv .rail,.fv .rail button,.fv .actions,.fv .rate{display:flex;align-items:center;gap:8px}
.fv .top{justify-content:space-between;background:white;border-bottom:1px solid #e2e8f0;padding:10px 18px}
.fv .top h2{font-size:18px;margin:0;font-weight:700}
.fv .top svg{color:#315fc4}
.fv .top button{color:#40506c;border:none;padding:6px;background:#f2f5fa;border-radius:8px}
.fv .workspace{margin-top:12px;min-width:0}
.fv .rail{overflow-x:auto;padding:0 2px 8px;gap:6px}
.fv .rail h3,.fv .rail small{display:none}
.fv .rail button{flex:none;background:white;color:#485d76;border:1px solid #dae3ef;border-radius:8px;padding:6px 11px;white-space:nowrap}
.fv .rail button:hover{border-color:#85a8e9}
.fv .rail button[aria-pressed=true]{background:#2457bc;border-color:#2457bc;color:white}
.fv .rail b{font-size:13px;font-weight:500}
.fv .rail b:before{content:"คัน "}
.fv .rail strong{font-weight:600}
.fv .panel{background:white;border:1px solid #dee6ef;border-radius:12px;padding:14px 16px}
.fv .title{font-size:16px;margin:0 0 10px;font-weight:700;color:#194582}
.fv .form{display:grid;gap:12px}
.fv .form fieldset{min-width:0;border:none;padding:0;margin:0}
.fv .form legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.fv .fields{display:grid;gap:12px;grid-template-columns:repeat(3,minmax(0,1fr))}
.fv .fields label,.fv .fields>div{font-size:14px;font-weight:500;color:#425770;min-width:0}
.fv .fields label:first-child:last-of-type{grid-column:span 2}
.fv .fields :is(input,select),.fv .rate{margin-top:4px;display:flex;align-items:center;width:100%;border:1px solid #cfd9e5;border-radius:8px;height:38px;font-size:15px;color:#132d47;padding:5px 10px;background:white}
.fv .rate{background:#effaf7;color:#086454;border-color:#cbeadf;font-weight:600}
.fv .actions{justify-content:flex-end;margin:14px 0;flex-wrap:wrap}
.fv .actions button{font-size:14px;height:36px;border-radius:8px;font-weight:600;padding:0 13px}
.fv summary{font-size:14px}
.fv .stage>summary{background:#f1f6ff;color:#194e9c;font-weight:600;padding:9px 12px;border-radius:8px}
.fv .flow-modal-polished{font-size:14px}
@media(max-width:600px){.fv .panel{padding:12px}.fv .fields{grid-template-columns:1fr;gap:8px}.fv .fields label:first-child:last-of-type{grid-column:auto}.fv .fields :is(input,select){font-size:16px}.fv .top h2{font-size:16px}}
.fv{background:linear-gradient(145deg,#f1f7ff,#f7f9fc 55%,#edf8f6);border:1px solid #ffffffde;border-radius:26px;box-shadow:0 24px 75px #102a4833}
.fv .top{padding:14px 20px;background:#ffffffbb;border-color:#e3ebf4}
.fv .top h2{gap:10px;color:#1b3657;letter-spacing:0}
.fv .top button{border-radius:50%;padding:8px;background:#edf3fa}
.fv .top button:hover{background:#deebfc}
.fv .summary-card,.fv .panel,.fv .batch{border-radius:19px;background:#ffffffed;border:1px solid #e1eaf4;box-shadow:0 3px 12px #2d4c7807}
.fv .summary-card{padding:15px;gap:14px}
.fv .rail{gap:8px;padding:1px 1px 10px;scrollbar-width:thin}
.fv .rail button{border-radius:99px;padding:8px 15px;background:#fff}
.fv .rail button[aria-pressed=true],.fv .actions button:last-child{background:#265ac7;color:white;box-shadow:0 3px 8px #1f57c123}
.fv .panel{padding:18px 20px}
.fv .panel[hidden]{display:none!important}
.fv .title{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:18px;margin:0 0 16px;color:#173d70}
.fv .title small{font-size:13px;font-weight:500;color:#466182;overflow-wrap:anywhere;background:#eef5fc;border-radius:20px;padding:4px 10px}
.fv .form,.fv .fields{gap:14px}
.fv .fields :is(input,select),.fv .rate{height:42px;border-radius:13px;border-color:#dce5f1;padding:7px 12px;margin-top:6px}
.fv .fields :is(input,select):focus{border-color:#648de8;box-shadow:0 0 0 3px #e9f1ff}
.fv .rate{background:#eafaf4;border-color:#d2f0e2}
.fv .actions{margin:17px 0}
.fv .actions button{border-radius:99px;min-height:39px;padding:0 17px}
.fv .stage,.fv .stage>summary{border-radius:15px}
.fv .stage>summary{padding:12px 15px;background:#f1f6fd}
.fv .batch{margin-top:12px;container-type:inline-size;overflow:hidden}
.fv .batch summary,.fv .batch .line,.fv .batch button{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fv .batch summary{padding:13px 18px;color:#214987;font-size:16px;font-weight:600;background:linear-gradient(110deg,#eff7ff,#f4f2ff);list-style:none}
.fv .batch summary::-webkit-details-marker{display:none}
.fv .batch .turn{margin-left:auto;transition:transform .2s}
.fv .batch[open] .turn{transform:rotate(90deg)}
.fv .batch fieldset{border:0;margin:0;min-width:0;padding:15px 18px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.fv .batch .count,.fv .batch .score{font-size:14px;padding:3px 10px;border-radius:20px;background:#e4eeff;color:#2155ad}
.fv .batch .line .count,.fv .batch .commit{margin-left:auto}
.fv .batch button{background:#edf4ff;color:#2555ac;border-radius:11px;padding:8px 13px;font-weight:600;border:none}
.fv .batch button.commit{background:#275dce;color:white;padding:10px 17px}
.fv .batch button:enabled:hover{filter:brightness(.95)}
.fv .batch button:disabled{opacity:.52;cursor:default}
.fv .batch :is(select,input[type=text]){flex:1 1 210px;min-width:0;width:100%;border:1px solid #d9e3f2;background:white;border-radius:11px;padding:9px 12px}
.fv .batch .fleetList{max-height:245px;overflow:auto;scrollbar-width:thin}
.fv .batch .fleetList label{display:grid;grid-template-columns:18px 1fr 1.45fr auto 90px;align-items:center;gap:10px;padding:9px 12px;cursor:pointer;border-radius:12px;overflow-wrap:anywhere}
.fv .batch .fleetList label:hover{background:#f6f9fd}
.fv .batch .fleetList label[data-active=true]{background:#eaf3ff;box-shadow:inset 3px 0 #3874dd}
.fv .batch .fleetList label[aria-disabled=true]{color:#65758c;cursor:default}
.fv .batch input[type=checkbox]{height:17px;width:17px;accent-color:#2764d9}
.fv .batch small{display:block;color:#62728a;font-size:14px}
.fv .batch .score{background:#f1f5fb;color:#48617f}
.fv .batch .review{background:#edf9f6;color:#166455;border-radius:13px;padding:12px 15px;overflow-wrap:anywhere;max-height:150px;overflow:auto}
.fv .batch [role=status]{color:#526884;flex:1 1 220px}
@container(max-width:610px){
.fv .batch fieldset{padding:12px}
.fv .batch .fleetList label{grid-template-columns:18px 1fr 1fr;gap:5px 10px}
.fv .batch .score{grid-column:2;justify-self:start}
.fv .batch .line strong{width:100%}
.fv .batch button{padding:8px 10px}
}
.fv summary::marker{color:#54749c}
.fv button:focus-visible,.fv summary:focus-visible{outline:2px solid #3163c2;outline-offset:2px}
@media(max-width:600px){.fv{border-radius:18px}.fv .panel,.fv .top{padding:13px}.fv .fields :is(input,select){font-size:16px}.fv .actions button{padding:0 10px}.fv .title{font-size:17px}.fv .summary-card{padding:12px}}
`}</style>
    <div className="fv w-full max-w-[940px] rounded-2xl bg-slate-50 shadow-xl"
      style={{display:"grid",gridTemplateRows:"auto minmax(0, 1fr)",height:"auto",maxHeight:"88dvh",minWidth:0,overflow:"hidden"}}>
      <header className="top">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><ClipboardList size={19}/>{documentMode ? `ประเมินเอกสาร · ${cars.length} คัน` : "ประเมินรายคัน"}</h2>
        <button type="button" className="rounded-lg bg-slate-100 p-2" aria-label="ปิดหน้าต่าง" onClick={close}><X size={18}/></button>
      </header>
      <div role="region" aria-label="รายการรถและขั้นตอนการประเมิน" tabIndex={0}
        className="p-3 sm:p-4"
        style={{ minHeight:0, minWidth:0, overflowY:"auto", overflowX:"auto", overscrollBehaviorY:"contain", WebkitOverflowScrolling:"touch", scrollbarGutter:"stable" }}>
        {catalog.state==="error" && <div role="alert" className="text-sm text-red-700">โหลดรายชื่อผู้ให้บริการไม่สำเร็จ <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>ลองใหม่</button></div>}
        {!cars.length && <p role="status" className="p-4 text-sm">{needsList && loadError ? loadError : needsList && !loaded ? "กำลังโหลดรถทุกคัน…" : "ไม่พบรถในเอกสาร"}</p>}
        <div ref={setSummaryHost} className="empty:hidden" />
        {documentMode && cars.length>1 && <details className="batch">
          <summary>
            <Truck size={20}/> จัดผู้ให้บริการหลายคัน
            <span className="count">{pending.length ? `รอบันทึก ${pending.length} คัน` : `${cars.length} คัน`}</span>
            <ChevronRight size={18} className="turn"/>
          </summary>
          <fieldset disabled={sending}>
            <div className="line">
              <strong>1 · เลือกรถ</strong>
              <button type="button" disabled={!readyCars.length} onClick={()=>selectCars(readyCars.map(x=>x.id))}>ทั้งหมด</button>
              <button type="button" disabled={!unassigned.length} onClick={()=>selectCars(unassigned.map(x=>x.id))}>ยังไม่มีซับ ({unassigned.length})</button>
              <button type="button" onClick={()=>selectCars([])}>ล้างที่เลือก</button>
              <b className="count" aria-live="polite">เลือก {targets.length} คัน</b>
            </div>
            <div className="line">
              <input type="text" aria-label="เลขคันหรือช่วงรถ" placeholder="พิมพ์เลขคัน เช่น 1-3 หรือ 1, 3, 5"
                value={spanText} onChange={e=>{setSpanText(e.target.value);notify("")}}
                onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(spanText.trim())selectRange()}}}/>
              <button type="button" disabled={!spanText.trim()} onClick={selectRange}>เลือกตามเลขคัน</button>
            </div>
            <div className="fleetList">
              {list.map(({id,index,car,row,available})=>{
                const checked=available && picked.includes(id);
                return <label key={id+index} data-active={checked} aria-disabled={!available}>
                  <input type="checkbox" disabled={!available} checked={checked}
                    onChange={e=>selectCars(e.target.checked?[...picked,id]:picked.filter(v=>v!==id))}/>
                  <span><strong>คันที่ {carNumber(car,index)}</strong><small>{car.car_license||"ยังไม่ระบุทะเบียน"}</small></span>
                  <span>{row?.name||"ยังไม่ได้เลือกซับ"}</span>
                  <span className="score">คะแนน {row?.grade||"—"}</span>
                  <span className={row?.failed?"text-red-700":row?.pending?"text-amber-700":"text-slate-500"}>
                    {row?.failed?"ตรวจสอบผล":!available?"ยังไม่พร้อม":row?.pending?"รอบันทึก":""}
                  </span>
                </label>
              })}
            </div>
            <div className="line">
              <strong>2 · เลือกซับ</strong>
              <select aria-label="ผู้ให้บริการสำหรับรถที่เลือก" value={batchId} onChange={e=>choose(e.target.value)}>
                <option value="">เลือกผู้ให้บริการ</option>
                {catalog.options.map(s=><option value={s.id} key={s.id}>{s.name} ({s.id})</option>)}
              </select>
              <button type="button" disabled={!targets.length||!batchId||!!spanText.trim()} onClick={assignGroup}>กำหนดให้ {targets.length} คัน</button>
            </div>
            {pending.length>0 && <div className="review">
              <strong>ตรวจสอบก่อนบันทึก · {pending.length} คัน</strong>
              {Array.from(review,([id,g])=><div key={id}><b>{g.name}</b> · คันที่ {g.numbers.join(", ")}</div>)}
            </div>}
            <div className="line">
              <span role="status">{notice || (spanText.trim()?"กดเลือกตามเลขคัน หรือกด Enter":picked.length?"กำหนดซับให้รถที่เลือก หรือล้างที่เลือก":pending.length&&!canSend?"ตรวจสอบรถและซับที่ยังไม่พร้อม":"เลือกกลุ่มถัดไปได้ก่อนบันทึกพร้อมกัน")}</span>
              <button type="button" disabled={!canSend||!!picked.length||!!spanText.trim()} onClick={saveGroup} className="commit">
                <Save size={16}/> {sending?"กำลังบันทึก…":`บันทึก ${pending.length} คัน`}
              </button>
            </div>
          </fieldset>
        </details>}
        <fieldset disabled={sending} className="workspace min-w-0 border-0 p-0" style={cars.length<2 ? {gridTemplateColumns:"minmax(0,1fr)"} : undefined}>
          {cars.length>1 && <nav className="rail" aria-label="เลือกรถ">
            <h3>รถในเอกสาร ({cars.length})</h3>
            {cars.map((car,i)=><button key={i} type="button" aria-pressed={i===active}
              onClick={()=>{setChoice(i);requestAnimationFrame(()=>document.getElementById("fleet-car-"+i)?.scrollIntoView({block:"nearest"}))}}>
              <b>{carNumber(car,i)}</b>
              <span><strong>{car.car_license || "ยังไม่ระบุทะเบียน"}</strong><small>{car.driver_name || "รอข้อมูลคนขับ"}</small></span>
            </button>)}
          </nav>}
          <div className="min-w-0">
          {cars.map((car,i)=>{
            const identity=JSON.stringify([car.requestId,car.unitCode]);
            return <section hidden={active!==i} id={"fleet-car-"+i} key={identity+i} className="panel">
              <h3 className="title">รถคันที่ {carNumber(car,i)}<small>{car.unitCode}</small></h3>
            {car.requestId && car.unitCode ? <VehiclePanel open requestId={car.requestId} vehicleNo={car.unitCode} unitCode={car.unitCode}
              summaryHost={i===summaryIndex ? summaryHost : null} documentMode={documentMode}
              documentNo={props.documentNo} replacedOldLicenses={props.replacedOldLicenses}
              controls={controls.current} setRows={setRows} target={car} catalog={catalog} lock={lock.current} panelId={"vehicle-panel-"+i} onClose={close} />
              : <p className="p-4 text-sm text-amber-700">ข้อมูลรหัสรถหรือรหัสคำขอไม่ครบ จึงไม่สามารถบันทึกได้</p>}
          </section>
        })}
          </div>
        </fieldset>
      </div>
    </div>
  </div>;
}
function VehiclePanel({controls,setRows,open,requestId,vehicleNo,unitCode,target,catalog,lock,panelId,summaryHost,documentMode,documentNo,replacedOldLicenses=[]}:FlowAssessmentModalProps & {
  controls:ControlMap;setRows:(fn:(prev:Record<string,BatchRow>)=>Record<string,BatchRow>)=>void;
  summaryHost:HTMLDivElement | null;target:Target;catalog:Catalog;lock:Set<string>;panelId:string
}) {
  const [rate,setRate]=useState({id:"",value:"",error:false});
  const [retryRate,setRetryRate]=useState(0);
  const [ready,setReady]=useState(false);

  const [data, setData] = useState<FlowResponseData>(emptyData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(""), [actionMessage, setActionMessage] = useState("");
  const [savingFlowId, setSavingFlowId] = useState<string | null>(null);
  const [dateDrafts, setDateDrafts] = useState<Record<string, FlowDraft>>({});
  const [vehicleExtraForm, setVehicleExtraForm] = useState<VehicleExtraForm>({ ...emptyVehicleExtraForm });
  const [savingWarehouseInfo, setSavingWarehouseInfo] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [documentAction, setDocumentAction] = useState<DisplayFlowRow | null>(null);
  const busyRef = useRef(false), loadVersion = useRef(0);
  const busy = loading || savingFlowId !== null || savingWarehouseInfo;
  const [companyFiles, setCompanyFiles] = useState<CompanyAttachment[]>([]);
  const [companyFilesLoading, setCompanyFilesLoading] = useState(false);
  const [companyFilesError, setCompanyFilesError] = useState("");
  const [companyFilesRefresh, setCompanyFilesRefresh] = useState(0);
  const selectedCar = data.cars[0];
  const supplierId=vehicleExtraForm.supplier_id;
  const supplier=catalog.options.find(x=>x.id===supplierId);
  const rateReady=!!supplierId && rate.id===supplierId && !rate.error;
  useEffect(()=>{
    if(!supplierId){setRate({id:"",value:"",error:false});return}
    const ctrl=new AbortController();
    setRate({id:"",value:"",error:false});
    void (async()=>{
      try{
        const res=await fetch(`${API_BASE}/rate_supplier.php?id=${encodeURIComponent(supplierId)}`,{cache:"no-store",signal:ctrl.signal});
        const json=await res.json();
        if(!res.ok || json?.success===false || json?.status==="error")throw Error();
        const item=Array.isArray(json.data)?json.data[0]:json.data ?? json;
        const value=key(item?.rating ?? item?.rate);
        if(!ctrl.signal.aborted)setRate({id:supplierId,value,error:false});
      }catch{if(!ctrl.signal.aborted)setRate({id:supplierId,value:"",error:true})}
    })();
    return ()=>ctrl.abort();
  },[supplierId,retryRate]);
  useEffect(()=>{
    if(savingWarehouseInfo || savingFlowId!==null || documentAction || picker)lock.add(panelId);
    return ()=>{lock.delete(panelId)};
  },[savingWarehouseInfo,savingFlowId,documentAction,picker,lock,panelId]);

  const approvedCompanyId = key(selectedCar?.company_master_code) || key(selectedCar?.company_id) || key(data.request.approved_company_id) || key(data.request.company_id);
  const approvedCompanyName = key(selectedCar?.company_master_name) || key(selectedCar?.company_name) || key(data.request.approved_company_name) || key(data.request.company_name);
  const companyRatingLabels: Record<string, string> = { E: "E (Excellent)", G: "G (Good)", P: "P (Pass)", I: "I (Improvement Required)" };
  const approvedCompanyRating = companyRatingLabels[key(selectedCar?.company_rating).toUpperCase()] || "ยังไม่มีข้อมูลเกรด";
  useEffect(() => {
    setCompanyFiles([]);
    setCompanyFilesError("");
    setCompanyFilesLoading(false);
    if (!summaryHost || !open || !hasId(requestId)) return;
    const controller = new AbortController();
    setCompanyFilesLoading(true);
    void (async () => {
      try {
        const response = await fetch(`${API_BASE}/fleet_attachments.php?request_id=${encodeURIComponent(String(requestId))}`, {
          cache: "no-store", signal: controller.signal, headers: { Accept: "application/json" },
        });
        const result = await response.json();
        if (!response.ok || result.success === false || !Array.isArray(result.data)) {
          throw new Error(result.message || "โหลดเอกสารแนบไม่สำเร็จ");
        }
        if (!controller.signal.aborted) setCompanyFiles(result.data);
      } catch (error) {
        if (!controller.signal.aborted) setCompanyFilesError(error instanceof Error ? error.message : "โหลดเอกสารแนบไม่สำเร็จ");
      } finally {
        if (!controller.signal.aborted) setCompanyFilesLoading(false);
      }
    })();
    return () => controller.abort();
  }, [open, requestId, companyFilesRefresh, summaryHost]);
  // เอกสารระดับบริษัทภายในคำขอ รวมไฟล์ที่ใช้ซ้ำไว้รายการเดียว
  const approvedCompanyFiles = useMemo(() => {
    const normalize = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
    const companyId = normalize(approvedCompanyId);
    const companyName = normalize(approvedCompanyName);
    const seen = new Set<string>();
    return companyFiles.filter(item => {
      const itemId = normalize(item.company_id);
      const matches = companyId && itemId
        ? companyId === itemId
        : Boolean(companyName && companyName === normalize(item.company_name));
      const fileId = String(item.attachment_id);
      if (!matches || seen.has(fileId)) return false;
      seen.add(fileId);
      return true;
    });
  }, [companyFiles, approvedCompanyId, approvedCompanyName]);
  async function fetchFlowData(): Promise<FlowLoadResult> {
    if (!hasId(requestId)) throw new Error("ไม่พบ Request ID");
    const version = loadVersion.current;
    const params = new URLSearchParams({ request_id: String(requestId) });
    const selectedVehicleIdentifier = key(unitCode) || key(vehicleNo);
    if (selectedVehicleIdentifier) params.set("vehicle_no", selectedVehicleIdentifier);
    const result = await readResponse<ApiResponse>(await fetch(`${FLOW_API_URL}?${params}`, { cache: "no-store", headers: { Accept: "application/json" } }));
    const normalized = normalizeApiData(result), allCars = normalized.cars;
    if (!same(normalized.request.id, requestId)) {
      throw new Error("Flow API ส่งข้อมูลคนละใบคำขอ กรุณารีเฟรชรายการ");
    }
    const exact = key(unitCode)
      ? allCars.find((car) => same(car.unit_code, unitCode))
      : allCars.find((car) => selectedVehicleIdentifier &&
          (same(car.unit_code, selectedVehicleIdentifier) || same(car.vehicle_no, selectedVehicleIdentifier)));
    const selected = exact;
    if (!selected) throw new Error("ไม่พบรถที่ตรงกับรหัสรถในคำขอนี้");
    if (selected) {
      normalized.cars = [selected];
      normalized.flow_data = normalized.flow_data.filter(f => same(f.request_id, normalized.request.id) && matchesCar(f, selected));
    }
    // เก็บสถานะประวัติจากข้อมูลจริง แต่ไม่ใช้กั้นการแสดงขั้นตอนจาก steps
    normalized.is_initialized = normalized.flow_data.some(f =>
      hasId(f.id) && same(f.request_id, normalized.request.id) &&
      normalized.cars.some(car => matchesCar(f, car)) &&
      normalized.steps.some(step => same(step.id, f.process_id))
    );
    if (version !== loadVersion.current) throw new Error("รายการอ้างอิงเปลี่ยนแล้ว กรุณาโหลดข้อมูลอีกครั้ง");
    setData(normalized);
    setDateDrafts(Object.fromEntries(normalized.flow_data.map(f => [key(f.id), toFlowDraft(f)])));
    return { car: normalized.cars[0], initialized: normalized.is_initialized, flowCount: normalized.flow_data.length };
  }
  const expectedWarehouse = useRef<string | null>(null);
  async function fetchVehicleWarehouseInfo(car = selectedCar) {
    if (!hasId(requestId) || !car) return;
    const version = loadVersion.current;
    const params = new URLSearchParams({ request_id: String(requestId), unit_code: target.unitCode });
    const result = await readResponse<{ status?: string; message?: string; data?: VehicleWarehouseInfoData | null; supplier_options?: string[] }>(await fetch(`${VEHICLE_WAREHOUSE_INFO_API_URL}&${params}`, { cache: "no-store" }));
    if (version !== loadVersion.current) return;
    const stored = result.data;
    if ((hasId(stored?.request_id) && !same(stored?.request_id,requestId)) ||
        (hasId(stored?.unit_code) && !same(stored?.unit_code,target.unitCode))) {
      throw Error("รหัสรถหรือคำขอที่ได้รับไม่ตรงกับรถคันนี้");
    }
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) throw Error("API ยังไม่ส่งข้อมูลรถรายคัน");
    const required = ["driver_name","driver_phone","car_license","company_id","company_name"];
    const absent = required.filter(field => !(field in stored));
    if (absent.length) throw Error("กรุณาตรวจ API driver_company ขาดฟิลด์ " + absent.join(", "));
    if (!("warehouse_id" in stored)) throw Error("กรุณาอัปเดต sve_info_caradd.php ให้ส่ง warehouse_id");
    expectedWarehouse.current = key(stored.warehouse_id) || null;
    const merged = toExtra(stored);
    merged.supplier_id = key(stored.company_id);
    merged.supplier_name = key(stored.company_name);
    setBaseline(merged.supplier_id);setFailed(false);
    setVehicleExtraForm(merged);
    setReady(true);
    return stored;
  }
  async function handleRefreshData() {
    if (busyRef.current || busy) return;
    setReady(false); setLoading(true); setError(""); setActionMessage("");
    try {
      const { car } = await fetchFlowData();
      await fetchVehicleWarehouseInfo(car);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (!open) return;
    const version = ++loadVersion.current;
    setData(emptyData); setReady(false); setDateDrafts({}); setPicker(null); setDocumentAction(null);
    setActionMessage(""); setError(""); setLoading(true);
    void (async () => {
      try { const { car } = await fetchFlowData(); if (loadVersion.current === version) await fetchVehicleWarehouseInfo(car); }
      catch (e) { if (loadVersion.current === version) setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ"); }
      finally { if (loadVersion.current === version) setLoading(false); }
    })();
    return () => { ++loadVersion.current; };
  }, [open, requestId, vehicleNo, unitCode]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepMap = useMemo(() => new Map(data.steps.map(s => [key(s.id), s])), [data.steps]);
  const flowRows = useMemo<DisplayFlowRow[]>(() => data.cars.flatMap(car => {
    const flows = data.flow_data.filter(f => same(f.request_id, data.request.id) && matchesCar(f, car));
    return [...data.steps].sort((a, b) => Number(a.process_level) - Number(b.process_level)).map(step => {
      const flow = flows.find(f => same(f.process_id, step.id));
      return {
        ...flow, id: flow?.id ?? `missing-${key(car.vehicle_no)}-${key(step.id)}`, request_id: data.request.id,
        process_id: step.id, vehicle_no: car.vehicle_no, unit_code: car.unit_code, license: flow?.license || car.license,
        str_date: flow?.str_date ?? null, end_date: flow?.end_date ?? null, sla: flow?.sla ?? null,
        request_truck_detail_id: flow?.request_truck_detail_id ?? car.detail_id, process: step.process,
        detail: step.detail, process_level: key(step.process_level), target_sla: step.sla ?? null
      };
    });
  }), [data]);
  const flowRowsByVehicle = useMemo(() => data.cars.map(car => {
    const rows = flowRows.filter(f => matchesCar(f, car));
    return {
      vehicle_no: car.vehicle_no, license: car.license, rows: rows.filter(f => !documentActionKind(f)),
      cancelDocumentFlow: rows.find(f => documentActionKind(f) === "cancel") ?? null,
      expiredDocumentFlow: rows.find(f => documentActionKind(f) === "expire") ?? null
    };
  }), [data.cars, flowRows]);
  function documentLocked(flow: DisplayFlowRow) {
    return flowRows.some(f => (hasId(f.unit_code) && hasId(flow.unit_code) ? same(f.unit_code, flow.unit_code) : same(f.vehicle_no, flow.vehicle_no)) && documentActionKind(f) && hasDate(f));
  }
  function updateExtra(field: ExtraKey, value: string) { setActionMessage(""); setVehicleExtraForm(p => ({ ...p, [field]: value })); }
  function getDraft(flow: DisplayFlowRow): FlowDraft {
    return dateDrafts[key(flow.id)] ?? toFlowDraft(flow);
  }
  function handleFlowDateChange(flow: DisplayFlowRow, field: FlowDateField, value: string) {
    const id = key(flow.id);
    setDateDrafts(previous => {
      const draft = previous[id] ?? toFlowDraft(flow);
      const dates = Number(flow.process_level) === 8 ? { str_date: value, end_date: value } : { [field]: value };
      return { ...previous, [id]: { ...draft, ...dates } };
    });
  }
  function handleFlowRemarkChange(flow: DisplayFlowRow, remark: string) {
    const id = key(flow.id);
    setDateDrafts(previous => ({ ...previous, [id]: { ...(previous[id] ?? toFlowDraft(flow)), remark } }));
  }
  async function runFlowAction(flow: DisplayFlowRow, rollback: boolean, overrides?: Partial<FlowDraft>) {
    if (busyRef.current || busy) return;
    if ((rollback || documentActionKind(flow)) && !canManageDocuments()) { setError("ติดต่อทีมสัญญาเพื่อแก้ไข"); return; }
    if (!canEditProcessLevel(flow.process_level)) { setError("คุณไม่มีสิทธิ์แก้ไขขั้นตอนนี้"); return; }
    const level = Number(flow.process_level), special = documentActionKind(flow) !== null, user = getCreatedBy();
    if (!user) { setError("ไม่พบข้อมูลผู้ใช้งานใน localStorage"); return; }
    if (rollback && (!special || !/^\d+$/.test(key(flow.id)) || !hasDate(flow))) { setError("ไม่พบรายการยกเลิกหรือหมดอายุ ที่บันทึกไว้สำหรับย้อนกลับ"); return; }
    if (!rollback && documentLocked(flow)) { setError("เอกสารถูกยกเลิกหรือหมดอายุ กรุณาย้อนกลับสถานะก่อน"); return; }
    if (!rollback && flow.str_date && flow.end_date) { setError("ขั้นตอนนี้บันทึกครบแล้ว ไม่สามารถแก้ไขซ้ำได้"); return; }
    const draft = { ...getDraft(flow), ...overrides };
    if (!rollback && (!draft.str_date || (draft.end_date && draft.end_date < draft.str_date))) { setError("กรุณาเลือกวันเริ่มและวันสิ้นสุดให้ถูกต้อง"); return; }
    if (rollback && !window.confirm(
      `ยืนยันย้อนกลับ “${flow.process}” ของรถคันที่ ${displayOrdinal(target.unitCode,flow.vehicle_no)} หรือไม่?\nระบบจะลบขั้นตอนนี้และตรวจสอบเพื่อคืนสถานะคำขอ`
    )) return;
    busyRef.current = true; setSavingFlowId(key(flow.id)); setError(""); setActionMessage(""); setPicker(null);
    try {
      const identity = { request_id: key(flow.request_id), process_id: key(flow.process_id), vehicle_no: key(flow.vehicle_no), unit_code: hasId(flow.unit_code) ? key(flow.unit_code) : null, user };
      const result = await postAction(rollback ? FLOW_ROLLBACK_API_URL : FLOW_UPDATE_API_URL, rollback
        ? { ...identity, flow_id: key(flow.id) }
        : { ...identity, process_level: level, str_date: draft.str_date, end_date: draft.end_date || null, sla: draft.end_date ? calculateSla(draft.str_date, draft.end_date) : 0, remark: draft.remark.trim() || null });
      setActionMessage(result.message || (rollback ? "ย้อนกลับสถานะเรียบร้อยแล้ว" : "บันทึกขั้นตอนเรียบร้อยแล้ว"));
      try { await fetchFlowData(); } catch (e) { setError(`บันทึกสำเร็จ แต่โหลดข้อมูลล่าสุดไม่สำเร็จ: ${e instanceof Error ? e.message : "กรุณารีเฟรช"}`); }
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "ดำเนินการไม่สำเร็จ"); }
    finally { busyRef.current = false; setSavingFlowId(null); }
  }
  const lastPublished=useRef("");
  const [baseline,setBaseline]=useState("");
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const id=carKey(target);
    const row:BatchRow={
      ordinal:selectedCar?.vehicle_no,
      id:supplierId,name:supplierId?supplier?.name || vehicleExtraForm.supplier_name || supplierId:"",
      grade:!supplierId?"—":rateReady?rate.value||"ไม่มีคะแนน":rate.error?"โหลดไม่สำเร็จ":"กำลังโหลด",
      available:ready && !busy && !!selectedCar,
      canSave:!supplierId || !!supplier,pending:ready && baseline!==supplierId,failed
    };
    const signature=JSON.stringify([id,row]);
    if(lastPublished.current!==signature){
      lastPublished.current=signature;
      setRows(prev=>({...prev,[id]:row}));
    }
    controls.set(id,{assign:(value)=>{
      if(value!==supplierId){setRate({id:"",value:"",error:false});setFailed(false);updateExtra("supplier_id",value)}
    },save:handleSaveWarehouseInfo});
    return ()=>{controls.delete(id)};
  });
  async function handleSaveWarehouseInfo(): Promise<boolean> {
    if (busyRef.current || busy || !selectedCar || !ready || (supplierId && supplierId !== baseline && !supplier)) return false;
    busyRef.current = true; setSavingWarehouseInfo(true); setError(""); setActionMessage("");
    try {
      const user = getCreatedBy(); if (!user) throw new Error("ไม่พบข้อมูลผู้ใช้งาน");
      if (supplierId !== baseline && supplierId && !supplier) throw Error("ไม่พบผู้ให้บริการที่เลือก");
      const payload: Record<string, unknown> = {
        action:"driver_company", request_id:key(requestId), unit_code:target.unitCode,
        expected_warehouse_id: expectedWarehouse.current, user,
        driver_name:vehicleExtraForm.driver_name.trim(),
        driver_phone:vehicleExtraForm.driver_phone.trim(),
        car_license:vehicleExtraForm.car_license.trim(),
        company_id:supplierId || null,
        company_name:supplierId ? (supplierId === baseline ? vehicleExtraForm.supplier_name : supplier?.name) : null,
        original_company_id:baseline || null
      };
      const result = await postAction(VEHICLE_WAREHOUSE_INFO_API_URL, payload);
      const check = await readResponse<{status?:string;data?:VehicleWarehouseInfoData | null}>(
        await fetch(VEHICLE_WAREHOUSE_INFO_API_URL+"&"+new URLSearchParams({request_id:key(requestId),unit_code:target.unitCode}),{cache:"no-store"}));
      const saved = check.data;
      if (!saved?.warehouse_id) throw Error("ยังยืนยันแถวคลังที่บันทึกไม่ได้ กรุณาโหลดใหม่");
      if (!saved || Array.isArray(saved)) throw Error("API แจ้งว่าบันทึกแล้ว แต่ GET ไม่ส่งข้อมูลรถรายคันใน data");
      if ((hasId(saved.unit_code) && !same(saved.unit_code,target.unitCode)) ||
          (hasId(saved.request_id) && !same(saved.request_id,requestId))) {
        throw Error("API ส่งข้อมูลรถหรือใบคำขอคนละรายการ กรุณาตรวจ request_id และ unit_code");
      }
      const fields = ["driver_name","driver_phone","car_license","company_id","company_name"] as const;
      const missing = fields.filter(field => !(field in saved));
      const mismatch = fields.filter(field => field in saved && key(saved[field]) !== key(payload[field]));
      if (missing.length || mismatch.length) {
        throw Error(["API แจ้งว่าบันทึกแล้ว แต่ยังยืนยันข้อมูลไม่ได้",
          missing.length ? "GET ไม่ส่งฟิลด์ " + missing.join(", ") : "",
          mismatch.length ? "ค่าที่อ่านกลับไม่ตรงใน " + mismatch.join(", ") : ""
        ].filter(Boolean).join(" · "));
      }
      setVehicleExtraForm(prev=>({...prev,supplier_name:key(saved.company_name)}));
      expectedWarehouse.current = key(saved.warehouse_id);
      setBaseline(supplierId);setFailed(false);
      setActionMessage(result.message || "บันทึกข้อมูลรถแล้ว");
      return true;
    } catch (e) { setFailed(true);setError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");return false; }
    finally { busyRef.current = false; setSavingWarehouseInfo(false); }
  }
  if (!open) return null;
  const request = data.request;
  const displayDocumentNo = key(documentNo) || key(request.running_doc);
  const visibleOldLicenses = Array.from(new Set(replacedOldLicenses.map(key).filter(v=>v && !["-","—","ไม่มีข้อมูลทะเบียนเก่า"].includes(v))));
  const usageEndDate = request.usage_end_date?.trim();
  const usageDateRange = usageEndDate
    ? formatDate(request.usage_date) + " - " + formatDate(usageEndDate)
    : formatDate(request.usage_date);
  const activeFlow = picker?.kind === "flow" ? flowRows.find(f => same(f.id, picker.flowId)) : undefined;
  const selectedDate = picker?.kind === "warehouse" ? vehicleExtraForm.warehouse_plan_date : activeFlow && picker?.kind === "flow" ? getDraft(activeFlow)[picker.field] : "";
  return (
    <div className="flow-modal-polished min-w-0">
      <style>{`.flow-modal-polished{font-family:inherit;font-size:14px;line-height:1.55;scrollbar-color:#cbd5e1 #f8fafc}.flow-modal-polished :is(button,input,textarea){font-family:inherit}.flow-modal-polished :is(button,input,textarea):focus-visible{outline:2px solid #2563eb;outline-offset:2px}.flow-modal-polished button{font-weight:600}@media(prefers-reduced-motion:reduce){.flow-modal-polished *{transition:none!important}}`}</style>
      <section>
        <div className="min-w-0">







          {error && <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700"><span>{error}</span><button type="button" aria-label="ปิดข้อความผิดพลาด" onClick={() => setError("")}><X size={15} /></button></div>}
          {actionMessage && <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-700"><CheckCircle2 size={17} />{actionMessage}</div>}
          {loading ? <div className="flex min-h-24 flex-col items-center justify-center gap-3 text-blue-600"><LoaderCircle size={34} className="animate-spin" />กำลังโหลดข้อมูล Request ID {requestId}...</div>
            : !hasId(request.id) ? <div className="py-16 text-center"><button type="button" onClick={handleRefreshData} className={`${buttonBase} bg-blue-700 text-white`}>ลองใหม่</button></div> : (
              <div className="space-y-2">
                {summaryHost && createPortal(
                  <section className="flow-modal-polished fleetBrief" aria-label="ข้อมูลคำขอและเอกสารแนบ">
<style>{`
.fleetBrief{background:white;border-radius:21px;box-shadow:0 5px 24px #284e8810,0 0 0 1px #e6eef9;color:#162e53;font-size:15px;line-height:1.5;container-type:inline-size;overflow:hidden}
.fleetBrief header{display:flex;align-items:center;gap:14px;padding:16px 22px;background:linear-gradient(108deg,#f3f9ff,#dfedff 70%,#e8e7ff);position:relative}
.fleetBrief .art{position:absolute;right:3%;bottom:0;width:31%;max-height:100%}
.fleetBrief .doc{max-width:57%;overflow-wrap:anywhere}
.fleetBrief .doc strong{display:block;font-size:20px;letter-spacing:.01em}
.fleetBrief .doc small{font-size:14px;color:#335999}
.fleetBrief .doc em{font:inherit;font-size:13px;color:#506588;margin-left:12px}
.fleetBrief i{display:grid;place-items:center;width:36px;height:36px;flex:none;border-radius:13px;background:#eaf3ff;color:#2364cb}
.fleetBrief header i{background:#3066dc;color:white;width:44px;height:44px;box-shadow:0 5px 12px #244ec126}
.fleetBrief .facts{display:grid;grid-template-columns:1fr 1.42fr 1.65fr;padding:18px 0}
.fleetBrief .facts>div{display:flex;padding:0 20px;gap:11px;overflow-wrap:anywhere;min-width:0}
.fleetBrief .facts>div+div{border-left:1px solid #edf1f8}
.fleetBrief .facts>div:nth-child(2) i{background:#f1edff;color:#7454cf}
.fleetBrief .facts>div:last-child i{background:#e3f8f4;color:#087b71}
.fleetBrief .facts small{display:block;font-size:14px;color:#60718a}
.fleetBrief b{display:block;margin:3px 0;font-weight:600;font-variant-numeric:tabular-nums}
.fleetBrief .tag{display:inline-block;padding:1px 10px;border-radius:20px;font-size:14px;background:#edf3ff;color:#325cbc}
.fleetBrief .tag.future{background:#def8ef;color:#086953}
.fleetBrief details{padding:0 20px 12px}
.fleetBrief details>summary{cursor:pointer;display:flex;align-items:center;gap:9px;padding:10px 13px;border-radius:13px;background:#f5f8fd;color:#285394;font-weight:600;list-style:none}
.fleetBrief summary::-webkit-details-marker{display:none}
.fleetBrief details>summary:hover,.fleetBrief details[open]>summary{background:#eaf2ff}
.fleetBrief .arrow{margin-left:auto;transition:transform .2s}
.fleetBrief details[open] .arrow{transform:rotate(90deg)}
@container(max-width:710px){
.fleetBrief .facts{grid-template-columns:1fr;gap:12px;padding:14px 0}
.fleetBrief .facts>div+div{border:0}
.fleetBrief .facts b{display:inline;margin-right:9px}
.fleetBrief .art{display:none}
.fleetBrief .doc{max-width:100%}
.fleetBrief .doc strong{font-size:17px}
.fleetBrief header,.fleetBrief details{padding-inline:14px}
}
`}</style>
<header>
<i><ClipboardList size={23}/></i>
<div className="doc"><small>เลขที่เอกสาร</small><em>Request ID: {request.id}</em><strong>{displayDocumentNo || "-"}</strong></div>
<svg aria-hidden="true" className="art" viewBox="0 0 260 88" fill="none">
<circle cx="166" cy="54" r="50" fill="#ffffff" opacity=".52"/>
<path d="M4 74H254M18 74V54H40V31H59V74M190 74V41H212V24H228V74" stroke="#bbcff5"/>
<path d="M10 42Q50 0 115 20T242 18" stroke="#88aff4" strokeDasharray="3 5"/>
<circle cx="241" cy="18" r="5" fill="#6491ee" stroke="white"/>
<g stroke="#3868be" strokeWidth="2" strokeLinejoin="round">
<rect x="76" y="18" width="86" height="46" rx="5" fill="#f9fcff"/>
<path d="M162 32H185L201 50V64H162Z" fill="#6395ed"/>
<path d="M171 37H183L193 50H171Z" fill="#e3f5ff"/>
<circle cx="99" cy="65" r="9" fill="#fff"/><circle cx="181" cy="65" r="9" fill="#fff"/>
<path d="M99 62v6M181 62v6M46 47h21M56 56h11M109 41h21m-8-8 8 8-8 8" strokeLinecap="round"/>
</g></svg>
</header>
<div className="facts">
<div><i><Building2 size={19}/></i><div><small>DC</small><b>{request.dc_code || "-"}</b><small>{request.dc_type || "-"}</small></div></div>
<div><i><Truck size={19}/></i><div><small>ประเภทรถ</small><b>{request.fleet_truck_type || "-"} · {request.fleet_type || "-"}</b><span className="tag">{formatNumber(request.qty)} คัน</span></div></div>
<div><i><CalendarDays size={19}/></i><div><small>{usageEndDate ? "วันที่ใช้งาน – วันที่สิ้นสุด" : "วันที่ใช้งาน"}</small><b>{usageDateRange}</b><span className={remaining(request.usage_date).startsWith("เหลือ") ? "tag future" : "tag"}>{remaining(request.usage_date)}</span></div></div>
</div>
<details>
<summary><ClipboardList size={17}/>ข้อมูลคำขอและเอกสารแนบ {approvedCompanyFiles.length > 0 && <span className="tag">{approvedCompanyFiles.length} ไฟล์</span>} <ChevronRight className="arrow" size={18}/></summary>
                      <div className="mt-4 grid gap-4 sm:grid-cols-3">
                        <DetailItem label="วันที่ขอ" value={formatDateTime(request.request_date)} />
                        <DetailItem label="ผู้ขอ" value={request.request_by} />
                        <DetailItem label="ผู้อนุมัติ" value={request.approved_by} />
                        <DetailItem label="Workload" value={formatNumber(request.workload)} />
                        <DetailItem label="Truck Turn" value={formatNumber(request.truckturn)} />
                        <DetailItem label="หมายเหตุ" value={request.remark || "-"} />
                      </div>
                      {documentMode && visibleOldLicenses.length>0 && <div className="mt-4"><SectionTitle>ทดแทนทะเบียนเก่า</SectionTitle><p className="mt-2 break-words">{visibleOldLicenses.join(" · ")}</p></div>}
                      {approvedCompanyName && !/^(?:ไม่ระบุ(?:ซัพพลายเออร์|ผู้ให้บริการ|บริษัท)|ไม่มีข้อมูล|[-—])$/.test(approvedCompanyName) &&
                        <p className="mt-4 break-words font-medium">ผู้ให้บริการ · {approvedCompanyName}{selectedCar?.company_rating && ` · ${approvedCompanyRating}`}</p>}
                      <div className="mt-3 space-y-2 text-sm">
                        {companyFilesLoading ? "กำลังโหลดเอกสารแนบ…" : companyFilesError ?
                          <button type="button" onClick={()=>setCompanyFilesRefresh(n=>n+1)} className="text-rose-700">โหลดเอกสารไม่สำเร็จ · ลองอีกครั้ง</button>
                          : approvedCompanyFiles.length ? approvedCompanyFiles.map(file=>
                            <a key={file.attachment_id} className="block break-all text-blue-700 hover:underline" target="_blank" rel="noopener noreferrer"
                              href={`${API_BASE}/fleet_attachments.php?action=file&id=${encodeURIComponent(String(file.attachment_id))}`}>{file.file_name || "เปิดเอกสารแนบ"} ↗</a>)
                          : <span className="text-slate-500">ไม่พบเอกสารแนบที่ตรงกับผู้ให้บริการ</span>}
                      </div>
                    </details>
                  </section>, summaryHost)}
                <section className="form">
                  <fieldset className="min-w-0">
                    <legend>ข้อมูลเพิ่มเติมของรถ</legend>
                    <div className="fields">


                    {(["driver_name","car_license","driver_phone"] as const).map((field,i)=>
                      <label key={field} className="space-y-1 font-semibold text-slate-600">
                        <span>{["ชื่อคนขับ","ทะเบียนรถ","เบอร์โทร"][i]}</span>
                        <input className={inputClass} disabled={busy || !ready} type={i===2?"tel":"text"} value={vehicleExtraForm[field]} onChange={e=>updateExtra(field,e.target.value)}/>
                      </label>)}
                  </div>
                  </fieldset>
                  <fieldset className="min-w-0">
                    <legend>ผู้ให้บริการและคะแนนประจำรถ</legend>
                    <div className="fields">



                    <label className="space-y-1 font-semibold text-slate-600 col-span-2 min-w-0">
                      <span>ผู้ให้บริการผู้ให้บริการ</span>
                      <select className={inputClass} disabled={busy || !ready || catalog.state!=="ready"} value={supplierId}
                        onChange={e=>{setRate({id:"",value:"",error:false});updateExtra("supplier_id",e.target.value)}}>
                        <option value="">{catalog.state==="loading"?"กำลังโหลดผู้ให้บริการ…":catalog.options.length?"เลือกผู้ให้บริการ":"ไม่พบผู้ให้บริการ"}</option>
                        {supplierId && !supplier && <option value={supplierId}>{vehicleExtraForm.supplier_name || supplierId}</option>}
                        {catalog.options.map(s=><option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}
                      </select>
                    </label>
                    <div className="space-y-1 font-semibold text-slate-600"><span>คะแนนผู้ให้บริการ</span>
                      <div aria-live="polite" className="rate">
                        {!supplierId?"—":rate.id!==supplierId?"กำลังโหลด…":rate.error?
                          <button type="button" className="text-red-700 underline" onClick={()=>setRetryRate(n=>n+1)}>โหลดไม่สำเร็จ ลองใหม่</button>:rate.value || "ยังไม่มีคะแนน"}
                      </div>
                    </div>
                  </div>
                  </fieldset>
                </section>
                <div className="actions">
                  <button type="button" disabled={busy} aria-label="รีเฟรชข้อมูลรถ" onClick={handleRefreshData} className={`${buttonBase} border border-blue-100 bg-blue-50 text-blue-700`}><RefreshCw size={15} className={loading ? "animate-spin" : ""} /><span className="hidden sm:inline">รีเฟรช</span></button>


                    <button type="button" disabled={busy || !ready || !selectedCar || (!!supplierId && supplierId !== baseline && !supplier)} onClick={handleSaveWarehouseInfo} className={buttonBase+" bg-blue-700 text-white disabled:opacity-50"}><Save size={15}/>บันทึกรถและผู้ให้บริการ</button>
                  </div>
                
                <details id={panelId} className="stage rounded-xl border border-slate-200 bg-white">
                  <summary className="cursor-pointer rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-semibold text-blue-800">
                    ขั้นตอนการดำเนินงาน
                    <span className="ml-2 inline-flex items-center gap-1 font-normal text-slate-600">
                      <Clock3 size={12}/>{flowRows.filter(hasDate).length ? flowRows.filter(hasDate).slice(-1)[0]?.process : "ยังไม่เริ่ม"}
                    </span>
                  </summary>

                  {flowRowsByVehicle.map(vehicle => {
                  const finals = [vehicle.cancelDocumentFlow, vehicle.expiredDocumentFlow]
                    .filter((f): f is DisplayFlowRow => f !== null);
                  const locked = finals.some(hasDate);
                  return <section key={key(vehicle.vehicle_no)} aria-label="จัดการหนังสือ"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800">จัดการหนังสือ{flowRowsByVehicle.length > 1 ? ` · รถคันที่ ${vehicle.vehicle_no}` : ""}</h3>
                      {!canManageDocuments() && <p className="text-xs text-slate-500">ติดต่อทีมสัญญาเพื่อแก้ไข</p>}
                      {finals.length < 2 && <p className="text-xs text-amber-700">ไม่พบขั้นตอน{[!vehicle.cancelDocumentFlow && "ยกเลิกหนังสือ", !vehicle.expiredDocumentFlow && "หนังสือหมดอายุ"].filter(Boolean).join(" และ ")} ใน Master Flow</p>}
                    </div>
                          <div className="flex flex-wrap items-center gap-2">{finals.map(flow => {
                            const saved = hasDate(flow), cancel = documentActionKind(flow) === "cancel", Icon = cancel ? Ban : FileWarning;
                            if (locked && !saved) return null;
                            const saving = savingFlowId === key(flow.id), allowed = canManageDocuments(), hintId = `document-action-hint-${key(flow.id)}`;
                            return <div key={key(flow.id)} className="group relative flex min-w-0 flex-wrap items-center gap-2" tabIndex={!allowed ? 0 : undefined} aria-label={!allowed ? "ติดต่อทีมสัญญาเพื่อแก้ไข" : undefined} aria-describedby={!allowed ? hintId : undefined} title={!allowed ? "ติดต่อทีมสัญญาเพื่อแก้ไข" : undefined}>
                              {saved ? <><span className={`${buttonBase} ring-1 ${cancel ? "bg-rose-100 text-rose-700 ring-rose-200" : "bg-amber-100 text-amber-700 ring-amber-200"}`}><Icon size={15} />{cancel ? "ยกเลิกหนังสือแล้ว" : "หนังสือหมดอายุแล้ว"}</span><button type="button" disabled={busy || !allowed} onClick={() => void runFlowAction(flow, true)} className={`${buttonBase} !rounded-full !text-sm border ${allowed ? "border-blue-200 bg-white text-blue-700 hover:bg-blue-50" : "pointer-events-none border-slate-200 bg-slate-100 text-slate-400"}`}>{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Undo2 size={14} />}{saving ? "กำลังย้อนกลับ..." : "ย้อนกลับสถานะ"}</button></>
                                : <button type="button" disabled={busy || !allowed} onClick={() => { setError(""); setDocumentAction(flow); }} className={`${buttonBase} !rounded-full !text-sm ${!allowed ? "pointer-events-none bg-slate-100 text-slate-400 ring-1 ring-slate-200" : `text-white shadow-sm ${cancel ? "bg-rose-600 hover:bg-rose-700" : "bg-amber-500 hover:bg-amber-600"}`}`}>{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Icon size={15} />}{cancel ? "ยกเลิกหนังสือ" : "หนังสือหมดอายุ"}</button>}
                              {!allowed && <span id={hintId} role="tooltip" className="pointer-events-none absolute right-0 top-full z-50 mt-2 w-max max-w-[240px] rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100 group-focus-within:opacity-100">ติดต่อทีมสัญญาเพื่อแก้ไข</span>}
                            </div>;
                          })}</div>
                  </section>;
                })}


                  {!data.steps.length ? <p className="py-10 text-center text-amber-600">ไม่พบขั้นตอนจาก Master Flow สำหรับคำขอนี้</p>
                    : !flowRows.length ? <p className="py-10 text-center text-slate-400">ไม่พบรถอ้างอิงสำหรับแสดงขั้นตอน</p> : flowRowsByVehicle.map(vehicle => {
                      const finals = [vehicle.cancelDocumentFlow, vehicle.expiredDocumentFlow].filter((f): f is DisplayFlowRow => f !== null);
                      const savedDocumentFlows = finals.filter(hasDate);
                      const locked = savedDocumentFlows.length > 0;
                      return <section key={key(vehicle.vehicle_no)} className="border-b border-slate-200">













                        <div className="relative isolate">
                          <div
                            aria-hidden={locked || undefined}
                            className={`px-4 py-5 ${locked ? "pointer-events-none min-h-[180px] overflow-hidden" : "overflow-x-auto"}`}
                          ><div className="flex min-w-max items-stretch">{vehicle.rows.map((flow, index) => {
                          const draft = getDraft(flow), invalid = Boolean(draft.str_date && draft.end_date && draft.end_date < draft.str_date), startSaved = Boolean(flow.str_date && !flow.end_date), saved = Boolean(flow.str_date && flow.end_date), started = Boolean(draft.str_date), complete = Boolean(draft.str_date && draft.end_date && !invalid);
                          const allowed = canEditProcessLevel(flow.process_level), target = Math.max(0, Math.ceil(Number(stepMap.get(key(flow.process_id))?.sla ?? flow.target_sla) || 0)), due = dueDate(draft.str_date, target), actual = calculateSla(draft.str_date, draft.end_date);
                          const daysLeft = due ? dayNumber(due) - dayNumber(toDateKey(new Date())) : null, overdue = target > 0 && (complete ? actual > target : daysLeft !== null && daysLeft < 0);
                          const slaText = complete ? actual === target ? "เสร็จตรงตามกำหนด" : actual > target ? `เสร็จเกินกำหนด ${actual - target} วัน` : `เสร็จก่อนกำหนด ${target - actual} วัน` : daysLeft === null ? "" : daysLeft > 0 ? `เหลืออีก ${daysLeft} วันจะครบกำหนด` : daysLeft === 0 ? "ครบกำหนดวันนี้" : `เกินกำหนด ${Math.abs(daysLeft)} วันแล้ว`;
                          return <div key={key(flow.id)} className="flex shrink-0 items-stretch"><article className={`flex h-full w-[270px] flex-col rounded-2xl border p-4 shadow-sm ${locked ? "border-slate-300 bg-slate-100" : saved ? "border-emerald-300 bg-emerald-50" : invalid ? "border-rose-300 bg-rose-50" : started ? "border-blue-200 bg-blue-50/40" : "border-slate-200 bg-white"}`}>
                            <div className="flex items-start justify-between gap-3"><span className={`flex h-8 w-8 items-center justify-center rounded-full ${locked ? "bg-slate-300 text-slate-600" : complete ? "bg-emerald-600 text-white" : started ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"}`}>{flow.process_level}</span><span className="rounded-full bg-white/70 px-2 py-1 text-sm text-slate-500">{locked ? "ไม่สามารถแก้ไขได้" : saved ? "บันทึกครบแล้ว" : startSaved ? "บันทึกวันเริ่มแล้ว" : complete ? "พร้อมบันทึก" : started ? "เลือกวันเริ่มแล้ว" : "รอดำเนินการ"}</span></div>
                            <div className="mt-3 min-h-[58px]"><p className="font-semibold leading-5 text-slate-800">{flow.process}</p>{flow.detail && <p className="mt-1 line-clamp-2 text-sm text-slate-400">{flow.detail}</p>}</div>
                            <div className="mt-4 space-y-3">
                              {(["str_date", "end_date"] as const).map(field => {
                                const label = field === "str_date" ? "วันที่เริ่ม" : "วันที่สิ้นสุด";
                                const fieldId = `flow-date-${key(flow.id)}-${field}`;
                                return (
                                  <div key={field}>
                                    <label htmlFor={fieldId} className="mb-1.5 block text-sm text-slate-400">{label}</label>
                                    <DateField
                                      id={fieldId}
                                      value={draft[field]}
                                      placeholder={`เลือก${label}`}
                                      disabled={busy || !allowed || locked || saved || (field === "str_date" ? startSaved : !draft.str_date)}
                                      title={!allowed ? "ไม่มีสิทธิ์แก้ไขขั้นตอนนี้" : undefined}
                                      onOpen={target => setPicker({ kind: "flow", flowId: key(flow.id), field, position: calendarPosition(target) })}
                                      onClear={() => handleFlowDateChange(flow, field, "")}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                            <label className="mt-3 block">
                              <span className="mb-1.5 block text-sm text-slate-500">หมายเหตุ</span>
                              <textarea
                                rows={2}
                                value={draft.remark}
                                placeholder={saved ? "ไม่มีหมายเหตุ" : "ระบุหมายเหตุ (ถ้ามี)"}
                                readOnly={saved || locked || !allowed}
                                tabIndex={locked ? -1 : undefined}
                                disabled={busy}
                                onChange={event => handleFlowRemarkChange(flow, event.target.value)}
                                className={`${inputClass} h-auto min-h-14 resize-y py-2`}
                              />
                            </label>
                            {invalid && <p className="mt-2 text-sm text-rose-600">วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่ม</p>}
                            <div className={`mt-4 rounded-xl p-3 ${overdue ? "bg-rose-50 ring-1 ring-rose-200" : complete ? "bg-emerald-50" : "bg-blue-50"}`}><div className="flex justify-between gap-3"><span className="text-sm text-slate-500">SLA กำหนด</span><span className="text-blue-700">{target > 0 ? `${target} วัน` : "ไม่ได้กำหนด"}</span></div>{draft.str_date && target > 0 && !invalid && <div className="mt-2 space-y-2 border-t border-slate-100 pt-2"><div className="flex justify-between gap-3"><span className="text-sm text-slate-400">วันครบกำหนด</span><span>{formatDate(due)}</span></div><div className="flex justify-between gap-3"><span className="text-sm text-slate-400">สถานะ SLA</span><span className={`max-w-[145px] text-right text-sm ${overdue ? "text-rose-600" : complete ? "text-emerald-600" : "text-blue-700"}`}>{slaText}</span></div>{complete && <div className="flex justify-between"><span className="text-sm text-slate-400">ใช้จริง</span><span>{actual} วัน</span></div>}</div>}</div>
                            <div className="min-h-3 flex-1" /><button type="button" disabled={busy || !allowed || locked || saved || !draft.str_date || invalid} onClick={() => runFlowAction(flow, false)} className={`${buttonBase} mt-auto w-full ${saved ? "bg-emerald-100 text-emerald-700" : locked ? "bg-slate-300 text-slate-500" : "bg-blue-700 text-white"}`}>{savingFlowId === key(flow.id) ? <LoaderCircle size={14} className="animate-spin" /> : saved ? <CheckCircle2 size={14} /> : locked ? <Ban size={14} /> : <Save size={14} />}{savingFlowId === key(flow.id) ? "กำลังบันทึก..." : !allowed ? "ไม่มีสิทธิ์แก้ไข" : locked ? "ไม่สามารถแก้ไขได้" : saved ? "บันทึกครบแล้ว" : startSaved ? "บันทึกวันสิ้นสุด" : draft.end_date ? "บันทึกวันที่" : "บันทึกวันเริ่ม"}</button><p className="mt-3 truncate text-sm text-slate-400">{flow.updated_by || flow.created_by || "ยังไม่มีผู้แก้ไข"}</p>
                          </article>{index < vehicle.rows.length - 1 && <div className="flex w-10 shrink-0 items-center justify-center"><div className="h-0.5 w-5 bg-slate-200" /><ChevronRight size={15} className="-ml-1 text-slate-300" /></div>}</div>;
                        })}</div></div>
                          {locked && (
                            <div className="absolute inset-0 z-10 flex overflow-y-auto bg-slate-200/30 py-4 sm:py-6">
                              <div className="m-auto w-full min-w-0 space-y-3 border-y border-slate-200/60 bg-slate-50/60 px-4 py-4 text-center sm:px-6">
                                {savedDocumentFlows.map(flow => {
                                  const isCancellation = documentActionKind(flow) === "cancel";
                                  const Icon = isCancellation ? Ban : FileWarning;
                                  const title = isCancellation ? "ยกเลิกหนังสือแล้ว" : "หนังสือหมดอายุแล้ว";
                                  const badgeClass = isCancellation ? "border-rose-200 bg-rose-100 text-rose-800" : "border-amber-200 bg-amber-100 text-amber-900";
                                  const remarkClass = isCancellation ? "border-rose-200/70 bg-rose-50/80 text-rose-950" : "border-amber-200/70 bg-amber-50/80 text-amber-950";
                                  return (
                                    <div key={key(flow.id)} className="mx-auto flex w-full max-w-2xl flex-col items-center gap-2">
                                      <p className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${badgeClass}`}>
                                        <Icon size={16} aria-hidden="true" />{title}
                                      </p>
                                      <p className={`max-w-full whitespace-pre-wrap break-words rounded-xl border px-4 py-2 text-center text-sm leading-relaxed ${remarkClass}`}>
                                        <span className="font-semibold">หมายเหตุ:</span>{" "}{flow.remark?.trim() || "ไม่ระบุ"}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </section>;
                    })}
                </details>
              </div>
            )}
        </div>
      </section>
      {documentAction && (
        <DocumentActionDialog
          key={key(documentAction.id)}
          flow={documentAction}
          initialRemark={getDraft(documentAction).remark}
          error={error}
          busy={busy}
          onClose={() => { setError(""); setDocumentAction(null); }}
          onConfirm={async remark => {
            const today = toDateKey(new Date());
            const saved = await runFlowAction(documentAction, false, { str_date: today, end_date: today, remark });
            if (saved) setDocumentAction(null);
          }}
        />
      )}
      {picker && (picker.kind === "warehouse" || activeFlow) && <div className="fixed inset-0 z-[100002]" onMouseDown={() => setPicker(null)}><div className="fixed max-h-[calc(100vh-24px)] w-[340px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-blue-100 bg-white shadow-2xl" style={picker.position} onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 bg-blue-50 px-4 py-3"><div><p className="font-semibold text-blue-700">{picker.kind === "warehouse" ? "เลือกวันที่จะเข้าคลัง" : picker.field === "str_date" ? "เลือกวันที่เริ่ม" : "เลือกวันที่สิ้นสุด"}</p><p className="mt-0.5 text-sm text-slate-400">{activeFlow?.process || `รถคันที่ ${displayOrdinal(target.unitCode,selectedCar?.vehicle_no)}`}</p></div><button type="button" aria-label="ปิดปฏิทิน" onClick={() => setPicker(null)}><X size={15} /></button></div>
        <Calendar locale={th} date={parseDate(selectedDate)} minDate={picker.kind === "flow" && picker.field === "end_date" && activeFlow && getDraft(activeFlow).str_date ? parseDate(getDraft(activeFlow).str_date) : undefined} onChange={(date: Date) => { if (picker.kind === "warehouse") updateExtra("warehouse_plan_date", toDateKey(date)); else if (activeFlow) handleFlowDateChange(activeFlow, picker.field, toDateKey(date)); setPicker(null); }} showMonthAndYearPickers color="#2563eb" />
      </div></div>}
    </div>
  );
}
function DocumentActionDialog({ flow, initialRemark, error, busy, onClose, onConfirm }: {
  flow: DisplayFlowRow;
  initialRemark: string;
  error: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (remark: string) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const remarkRef = useRef<HTMLTextAreaElement>(null);
  const [remark, setRemark] = useState(initialRemark);
  const isCancellation = documentActionKind(flow) === "cancel";
  const Icon = isCancellation ? Ban : FileWarning;
  const title = isCancellation ? "ยืนยันยกเลิกหนังสือ" : "ยืนยันบันทึกหนังสือหมดอายุ";
  const accent = isCancellation ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800";
  const confirmBackground = isCancellation ? "#be123c" : "#92400e";
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    remarkRef.current?.focus();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="flow-document-action-title"
      aria-busy={busy}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/55"
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      <form onSubmit={event => { event.preventDefault(); if (!busy) void onConfirm(remark); }}>
        <header className="flex items-start gap-3 border-b border-slate-100 p-4 sm:p-5">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent}`}><Icon size={20} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h3 id="flow-document-action-title" className="text-base font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-500">
              รถคันที่ {displayOrdinal(flow.unit_code,flow.vehicle_no)}{flow.license && flow.license !== "-" ? ` · ทะเบียน ${flow.license}` : ""}
            </p>
          </div>
          <button type="button" aria-label="ปิดหน้าต่างยืนยัน" disabled={busy} onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50">
            <X size={17} />
          </button>
        </header>
        <div className="space-y-3 p-4 sm:p-5">
          <label className="block text-sm font-semibold text-slate-700" htmlFor="flow-document-action-remark">
            หมายเหตุ <span className="font-normal text-slate-500">(ถ้ามี)</span>
          </label>
          <textarea
            ref={remarkRef}
            id="flow-document-action-remark"
            rows={3}
            value={remark}
            disabled={busy}
            onChange={event => setRemark(event.target.value)}
            placeholder={isCancellation ? "ระบุเหตุผลที่ยกเลิกหนังสือ" : "ระบุรายละเอียดเกี่ยวกับหนังสือหมดอายุ"}
            className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
          />
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
          <button type="button" disabled={busy} onClick={onClose}
            className="h-10 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-50">
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={busy}
            style={{ backgroundColor: confirmBackground, color: "#fff" }}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold shadow-sm transition hover:brightness-90 focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-75"
          >
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} aria-hidden="true" />}
            {busy ? "กำลังบันทึก…" : isCancellation ? "ยืนยันยกเลิกหนังสือ" : "ยืนยันหนังสือหมดอายุ"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
function DateField({ id, value, placeholder, disabled, title, onOpen, onClear }: {
  id: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  title?: string;
  onOpen: (target: HTMLButtonElement) => void;
  onClear: () => void;
}) {
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <div className={`flex h-10 min-w-0 items-center rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 ${disabled ? "bg-slate-100 text-slate-500" : "bg-white"}`}>
      <button
        ref={dateButtonRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        onClick={event => onOpen(event.currentTarget)}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-l-xl px-3 text-left disabled:cursor-not-allowed"
      >
        <CalendarDays size={14} className="shrink-0 text-blue-500" aria-hidden="true" />
        <span className="truncate tabular-nums">{value ? formatDate(value) : placeholder}</span>
      </button>
      {value && !disabled && (
        <button
          type="button"
          aria-label={`ล้างวันที่ในช่อง ${placeholder}`}
          className="h-full shrink-0 rounded-r-xl border-l border-slate-100 px-3 text-rose-600 hover:bg-rose-50"
          onClick={() => {
            onClear();
            dateButtonRef.current?.focus();
          }}
        >
          ล้าง
        </button>
      )}
    </div>
  );
}
function SectionTitle({ children }: { children: ReactNode }) { return <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-semibold text-slate-800 before:h-4 before:w-1 before:rounded-full before:bg-blue-600 before:content-['']">{children}</h3>; }
function DetailItem({ label, value }: { label: string; value?: string | null }) { return <div><p className="text-sm text-slate-400">{label}</p><p className="mt-1 break-words font-semibold text-slate-700">{value || "-"}</p></div>; }
