// 在 Supabase 建好项目后，把下面两项填上，重新部署即可开启云同步。
// 未配置（保持空字符串）时，网页版自动退回「仅本机」模式：数据只存在浏览器本地，
// 功能照常用，但 TA 打不开、也不能一起写。
window.DIARY_CONFIG = {
  // Supabase 项目 Settings → API → Project URL，例如 'https://abcxyz.supabase.co'
  supabaseUrl: '',
  // 同一页面的 anon / public key（可以公开，不必保密）
  anonKey: '',
};
