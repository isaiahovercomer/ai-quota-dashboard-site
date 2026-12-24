/* Interface translations. User-provided values are never changed. */
(function () {
  'use strict';
  const entries = {
    'AI額度即時儀表板':'AI Quota Dashboard',
    '把各家 AI 的使用額度、API 花費與餘額集中在一個畫面。登入後，你的設定會在所有裝置同步，伺服器每 15 分鐘自動幫你更新。':'See AI usage, API spending and balances in one place. Sign in to sync settings across devices; the server refreshes every 15 minutes.',
    '使用 Google 帳號登入':'Sign in with Google', '網站尚未完成後端設定（Google 登入用戶端 ID 或後端網址），請稍後再試。':'The server or Google sign-in is not configured yet. Please try again later.',
    '隱私權政策':'Privacy policy','支援':'Support','立即更新':'Refresh now','我的額度':'My quotas','還沒有勾選任何服務，從下面清單勾選要顯示的項目。':'No services selected. Choose services from the list below.',
    '要顯示哪些服務':'Services to display','勾選的會出現在上方；點名稱可以設定資料來源。':'Selected services appear above. Select a name to configure its data source.',
    '加到主畫面':'Add to home screen','安裝到主畫面':'Install on home screen','帳號':'Account',
    '在 Android／iPhone App 或其他電腦用同一個 Google 帳號登入，就會看到同一份設定、金鑰與數字。':'Sign in with the same Google account on the Android or iPhone app or another computer to see the same settings, keys and figures.',
    '登出':'Sign out','刪除我的資料':'Delete my data','關於':'About',
    '• 伺服器每 15 分鐘自動查詢一次，打開時看到的就是最新數字；按右上角 ↻ 可立即更新。':'• The server checks every 15 minutes. Select ↻ to refresh now.',
    '• 金鑰加密保存在後端，只用來向各家官方 API 查詢你自己的帳戶。超過 30 天沒打開會暫停自動更新。':'• Keys are encrypted on the server and used only to query your own accounts through official APIs. Automatic updates pause after 30 days of inactivity.',
    '返回':'Back','設定資料來源與顯示方式':'Configure the data source and display','只儲存':'Save only','儲存並測試':'Save and test',
    '手動':'Manual','自訂':'Custom','官方':'Official','已到重置時間':'Reset due','已重置':'Reset',
    '尚未取得資料':'No data yet','點這裏設定金鑰':'Select to set a key','按 ↻ 立即更新':'Select ↻ to refresh','餘額不足，API 已無法使用':'Insufficient balance; API unavailable','API 可用':'API available','沒有資料':'No data','點這裏檢查設定':'Select to check settings','尚未設定金鑰':'Key not configured',
    '尚未設定 Team ID':'Team ID not configured','尚未設定網址':'URL not configured','金鑰無法讀取，請重新貼上':'Could not read the key. Please paste it again.','連線失敗':'Connection failed','回傳格式看不懂':'Unrecognized response format','金鑰無效或已過期 (401)':'Invalid or expired key (401)','沒有權限，需 Admin 金鑰 (403)':'Permission denied; an Admin key is required (403)','網址不存在 (404)':'URL not found (404)','查詢太頻繁 (429)':'Too many requests (429)',
    '登入已過期，請重新登入':'Session expired. Please sign in again.','Google 登入驗證失敗':'Google sign-in verification failed','Google 帳號信箱尚未驗證':'Google account email is not verified','後端尚未完成設定':'Server setup is incomplete',
    '已取消 Google 登入':'Google sign-in cancelled','登入驗證不符，請再按一次登入':'Sign-in verification failed. Please try again.','登入中…':'Signing in…','已刪除你的資料':'Your data was deleted',
    '確定要刪除你在這個服務的所有資料（設定、金鑰、查詢結果、登入狀態）嗎？無法復原。':'Delete all your data in this service, including settings, keys, results and sessions? This cannot be undone.',
    '設定服務':'Configure service','顯示在主畫面上':'Show on dashboard','勾選後出現在「我的額度」':'Enable to show under My quotas','顯示':'Show','卡片預覽':'Card preview','資料來源':'Data source','顯示名稱':'Display name','名稱':'Name','網址':'URL','金鑰':'Key','JSON 網址':'JSON URL','Bearer token（選填）':'Bearer token (optional)','貼上金鑰':'Paste key','清除已儲存的金鑰':'Clear saved key','在 console.x.ai 的 Settings 可以看到':'Find this under Settings at console.x.ai',
    '滿額基準（選填）':'Full balance (optional)','每月預算（美元）':'Monthly budget (USD)','留空會自動用你的總儲值當滿額':'Leave blank to use total credits as the full amount','例如你通常儲值多少，填了才有進度條':'Enter your usual balance to show a progress bar','用來算進度條百分比':'Used to calculate the progress bar','開啟建立金鑰的網頁 ↗':'Open key creation page ↗',
    '額度數字':'Quota figures','照 App 裏看到的填。設了重置週期，到期會自動回到滿額並重新倒數。':'Enter the figures shown in the app. A reset interval restores the full quota and restarts the countdown.',
    '第一條（大字＋進度條）':'First row (large text and progress bar)','第二條（選填，名稱留空就不顯示）':'Second row (optional; leave name blank to hide)','名稱（週／段）':'Name (week / period)','百分比 %':'Percentage %','數字是「剩餘」':'Figure is remaining','數字是「已用」':'Figure is used','甚麼時候重置':'When does it reset?','幾天幾小時後':'After days and hours','每週固定時間':'Weekly at a set time','每天固定時間':'Daily at a set time','星期':'Day of week','幾點':'Time','每天幾點':'Time each day',
    '照 App 寫的填，例如「週四 08:30 重設」。之後每週自動回到滿額，不用再改。':'Enter the time shown in the app, for example Thursday 08:30. The quota resets each week.','每天這個時間自動回到滿額。':'The quota resets at this time every day.','天':'Days','小時':'Hours','例如「4 天 6 小時後重置」就填 4 和 6；兩格都空白＝不顯示倒數':'For a reset in 4 days and 6 hours, enter 4 and 6. Leave both blank to hide the countdown.','重置週期（小時）':'Reset interval (hours)','到期後自動回到滿額並重新倒數，例如每 5 小時填 5；0 或空白＝不自動':'Resets the quota and countdown automatically. For every 5 hours, enter 5; use 0 or blank to disable.',
    '✅ 已儲存！上面就是顯示的樣子。':'✅ Saved! The preview is shown above.','測試中…':'Testing…','✅ 成功！上面就是顯示的樣子。':'✅ Success! The preview is shown above.',
    '安裝後就像 App 一樣從主畫面打開。':'Once installed, open it from your home screen like an app.','在 Safari 點下方':'In Safari, tap','分享':'Share','按鈕 →':'→','加入主畫面':'Add to Home Screen','在瀏覽器選單選「安裝應用程式」或「加到主畫面」。':'Choose “Install app” or “Add to home screen” from your browser menu.',
    '週日':'Sunday','週一':'Monday','週二':'Tuesday','週三':'Wednesday','週四':'Thursday','週五':'Friday','週六':'Saturday',
    'OpenAI API 花費':'OpenAI API spending','Claude API 花費':'Claude API spending','DeepSeek API 餘額':'DeepSeek API balance','xAI／Grok API 餘額':'xAI / Grok API balance','Kimi API 餘額':'Kimi API balance','OpenRouter 剩餘額度':'OpenRouter remaining credits','自訂 JSON 網址':'Custom JSON URL','手動輸入':'Manual entry',
    '官方介面 · 金鑰貼一次永久有效':'Official API · save your key once','官方介面 · Management 金鑰＋Team ID':'Official API · Management key + Team ID','進階 · 讀你自己的網址':'Advanced · read your own URL','訂閱方案（ChatGPT、Gemini、Grok…）· 自動倒數':'Subscriptions (ChatGPT, Gemini, Grok…) · automatic countdown',
    'OpenAI Admin 金鑰（sk-admin-…）':'OpenAI Admin key (sk-admin-…)','Anthropic Admin 金鑰（sk-ant-admin…）':'Anthropic Admin key (sk-ant-admin…)','DeepSeek API 金鑰（sk-…）':'DeepSeek API key (sk-…)','xAI Management 金鑰':'xAI Management key','Kimi API 金鑰（sk-…）':'Kimi API key (sk-…)','OpenRouter 金鑰（sk-or-…）':'OpenRouter key (sk-or-…)',
    '到 platform.openai.com → Settings → Organization → Admin keys 建立 Admin 金鑰（一般 sk-proj 金鑰查不到花費）。顯示本月（UTC）累計花費。':'Create an Admin key at platform.openai.com → Settings → Organization → Admin keys. Ordinary sk-proj keys cannot access spending. Shows this month’s spending in UTC.',
    '到 Claude Console → Settings → Admin keys 建立 Admin 金鑰（需組織管理員）。顯示本月（UTC）API 花費，不是 Claude 訂閱用量。':'Create an Admin key in Claude Console → Settings → Admin keys (organization administrator required). Shows this month’s API spending in UTC, not Claude subscription usage.',
    '到 platform.deepseek.com → API keys 建立金鑰。顯示 API 帳戶餘額；DeepSeek 聊天 App 是免費的，沒有額度可顯示。':'Create a key at platform.deepseek.com → API keys. Shows the API account balance; the free DeepSeek chat app has no quota to display.',
    '到 console.x.ai → Management keys 建立 Management 金鑰並填 Team ID。這是 API 預付餘額，不是 SuperGrok 訂閱額度（訂閱請用「手動輸入」）。':'Create a Management key at console.x.ai → Management keys and enter your Team ID. This is the prepaid API balance, not the SuperGrok subscription quota (use Manual entry for that).',
    '到 platform.kimi.ai（國際版）或 platform.moonshot.cn（中國版）建立 API 金鑰，兩個版本都會自動試。顯示 API 可用餘額。':'Create an API key at platform.kimi.ai (international) or platform.moonshot.cn (China). Both are tried automatically. Shows available API balance.',
    '到 openrouter.ai → Settings → API Keys 建立金鑰。顯示剩餘額度（總儲值 − 已用）。':'Create a key at openrouter.ai → Settings → API Keys. Shows remaining credits (total credits minus usage).',
    '網址要回傳：{"rows":[{"label":"週","percent":84,"mode":"remaining","resetAt":"2026-11-24T18:00:00+08:00"}]}\nmode 可填 remaining 或 used；resetAt 可填 ISO 時間或 Unix 秒。花費型可回傳 {"amount":42.7,"budget":100}。':'The URL should return: {"rows":[{"label":"Week","percent":84,"mode":"remaining","resetAt":"2026-11-24T18:00:00+08:00"}]}\nUse remaining or used for mode; resetAt accepts ISO time or Unix seconds. Spending can use {"amount":42.7,"budget":100}.',
    'ChatGPT、Gemini、Grok、Muse、Claude 訂閱等沒有公開的額度介面，只能手動填。設好重置週期後會自動倒數，到期自動回到滿額。':'Subscriptions such as ChatGPT, Gemini, Grok, Muse and Claude have no public quota API, so enter them manually. A reset interval automatically counts down and restores the full quota.'
  };
  const originals = new WeakMap();
  function translate(value) {
    if (AQLocale.current() === 'zh') return value;
    if (entries[value] !== undefined) return entries[value];
    const marked = value.match(/^(⚠|❌) (.+)$/);
    if (marked) return marked[1] + ' ' + translate(marked[2]);
    const retry = value.match(/^(刪除失敗|同步失敗)，請重試：(.*)$/);
    if (retry) return (retry[1] === '刪除失敗' ? 'Deletion failed. Please try again: ' : 'Sync failed. Please try again: ') + translate(retry[2]);
    const serverError = value.match(/^伺服器錯誤 \((\d+)\)$/);
    if (serverError) return 'Server error (' + serverError[1] + ')';
    return value.replace(/^已選 (\d+)$/, 'Selected $1').replace(/^上次更新 (.+) · 每 15 分鐘自動更新$/, 'Last updated $1 · refreshes every 15 minutes').replace('尚未更新 · 按右邊 ↻ 立即更新','Not updated yet · select ↻ to refresh').replace('更新中…','Refreshing…').replace(/^已設定 (.+)，留空不變更$/, 'Set: $1; leave blank to keep').replace(/^顯示 (.+)$/, 'Show $1').replace(/^Google 登入失敗：/, 'Google sign-in failed: ')
      .replace(/(\d+)天(\d+)小時後重置/g,'Resets in $1d $2h').replace(/(\d+)小時(\d+)分後重置/g,'Resets in $1h $2m').replace(/(\d+)分鐘後重置/g,'Resets in $1m').replace(/(\d+)天(\d+)時/g,'$1d $2h').replace(/(\d+)時(\d+)分/g,'$1h $2m').replace(/(\d+)分/g,'$1m')
      .replace(/^餘額 /,'Balance ').replace(/^本月 /,'This month ').replace(/^未設預算/,'No budget set').replace(/^剩 /,'Remaining ').replace(/ · 滿 /,' · Full ').replace(/已用/g,' used ').replace(/剩餘 /g,' remaining ');
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent=node.parentElement;
      if (!parent || parent.closest('script,style,textarea,.nm,.t,#eTitle,#email')) return;
      let original=originals.get(node);
      if (!original || (node.data !== original.rendered && node.data !== original.source)) original={source:node.data};
      const trimmed=original.source.trim();
      const translated=translate(trimmed);
      original.rendered=original.source.replace(trimmed,translated); originals.set(node,original);
      if (node.data !== original.rendered) node.data=original.rendered;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches('script,style,textarea')) return;
      for (const attr of ['aria-label','placeholder']) {
        if (!node.hasAttribute(attr)) continue;
        let originalsByAttr=originals.get(node) || {}; const value=node.getAttribute(attr);
        let original=originalsByAttr[attr];
        if (!original || (value!==original.rendered && value!==original.source)) original={source:value};
        original.rendered=translate(original.source); originalsByAttr[attr]=original; originals.set(node,originalsByAttr);
        if (value!==original.rendered) node.setAttribute(attr,original.rendered);
      }
      node.childNodes.forEach(visit);
    }
  }
  window.AQI18n={translate};
  document.addEventListener('DOMContentLoaded',()=>{
    const apply=()=>{ document.documentElement.lang=AQLocale.current()==='zh'?'zh-Hant':'en'; visit(document.documentElement); document.title=translate('AI額度即時儀表板'); };
    new MutationObserver(records=>records.forEach(record=>{
      if (record.type==='characterData') visit(record.target);
      else if (record.type==='attributes') visit(record.target);
      else record.addedNodes.forEach(visit);
    })).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder']});
    document.querySelectorAll('.lang-toggle').forEach(button => button.addEventListener('click',()=>{AQLocale.set(AQLocale.current()==='zh'?'en':'zh'); if (typeof render === 'function') render(); if (typeof E !== 'undefined' && E) drawEdit(); apply();}));
    apply();
  });
})();
