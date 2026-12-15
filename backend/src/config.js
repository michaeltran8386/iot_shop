// Written by kit.mjs from docs/ba-session.json. The only place that knows the names of the roles and how accounts are made.
export const ACCOUNTS_MODE = "self-signup"; // self-signup | invite | sso | none
export const ROLES = ["Sinh viên","Quản trị viên"];
export const DEFAULT_ROLE = "Sinh viên"; // self-signup: the server gives this role, never the browser
export const MANAGER_ROLES = ["Quản trị viên"]; // may invite and lock accounts, read the audit log
export const SCREEN_PATHS = {"reset":"/dat-lai-mat-khau","invite":"/kich-hoat"}; // links in the mails
export const AI_TOPICS = ["cấu hình hạn mức quota","kho linh kiện chuẩn iot102","chủ đề đồ án mẫu iot102","đồ án iot102","linh kiện sẵn có (đồ trường phát)","lịch sử hội thoại ai","bản chụp giải pháp bất biến","nhu cầu linh kiện ngoài kho"]; // words that make a question "about this product" for the assistant
