// ==============================================
// 哈啰净化 核心脚本 Egern 新版ctx
// 单文件同时支持 request / response 两种类型引用
// 移植：QX helloobike.snippet + easybike-ad.js
// 引擎：Egern javascript-api
// ==============================================
export default async function (ctx) {
    // 判断当前脚本运行阶段
    // Request阶段：仅有ctx.request，无ctx.response
    // Response阶段：同时存在 ctx.request + ctx.response
    const isRequestStage = !!ctx.request && !ctx.response;
    const isResponseStage = !!ctx.request && !!ctx.response;

    // ===================== Request 分支：广告拦截、mock响应 =====================
    if (isRequestStage) {
        const url = ctx.request.url;

        // 需要直接返回200空响应的广告地址正则列表（QX reject-200）
        const reject200Rules = [
            /^https?:\/\/api-htp\.beizi\.biz\/mb\/sdk0\/json(?:\?|$)/,
            /^https?:\/\/adservice\.sigmob\.cn\/(?:hb\/v2\/ad|ad\/v4)(?:\?|$)/,
            /^https?:\/\/tm\.sigmob\.cn\/(?:waterfall\/v1|strategy\/v6)(?:\?|$)/,
            /^https?:\/\/(?:mi|v2mi)\.gdt\.qq\.com\/(?:gdt_mview\.fcg|server_bidding2)(?:\?|$)/
        ];

        // 遍历匹配广告，直接返回空200阻断
        for (const reg of reject200Rules) {
            if (reg.test(url)) {
                ctx.respond({
                    status: 200,
                    headers: { "Content-Type": "text/plain" },
                    body: ""
                });
                return;
            }
        }

        // QX script-echo-response 固定资源mock空json
        const echoJsonRule = /^https:\/\/resource\.51downapp\.cn\/f414fbc17c411b4e986ba8891c738a49\.json\?(?:[^#]*&)?md5=e5230c919f7e3f3af3256161fbfaa0e2&(?:[^#]*&)?hbe_qx_ui=1\.3$/;
        if (echoJsonRule.test(url)) {
            ctx.respond({
                status: 200,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            return;
        }

        // 没有匹配到拦截规则，放行原始请求
        return;
    }

    // ===================== Response 分支：JSON净化（easybike-ad核心逻辑） =====================
    if (isResponseStage) {
        const reqUrl = ctx.request.url;
        const host = new URL(reqUrl).hostname;

        // 需要净化的哈啰业务接口域名
        const targetHostReg = /^(api|marketingapi|entertainment)\.hellobike\.com$|^taxiapi\.hellobike\.com$/;
        // 非目标域名直接放行
        if (!targetHostReg.test(host)) return;
        // 响应体为空直接放行
        if (!ctx.response.body) return;

        let rawText;
        try {
            // 读取响应文本
            rawText = await ctx.response.body.text();
        } catch (err) {
            console.log("[哈啰净化] 读取响应body失败：", err.message);
            return;
        }

        let jsonData;
        try {
            jsonData = JSON.parse(rawText);
        } catch (err) {
            // 不是JSON格式，不处理直接放行
            return;
        }

        /**
         * 递归清洗函数
         * 移除广告、贷款金融、推广卡片、弹窗、banner、会员营销入口
         */
        const cleanJson = (obj) => {
            if (!obj || typeof obj !== "object") return;

            if (Array.isArray(obj)) {
                // 数组：过滤广告项，从后往前遍历防止下标错乱
                for (let i = obj.length - 1; i >= 0; i--) {
                    const item = obj[i];
                    // 广告标记条件，和原版easybike-ad对齐
                    if (
                        item?.is_promotion === true ||
                        item?.type === "ad" ||
                        item?.tag === "loan" ||
                        item?.tag === "finance" ||
                        item?.ad_info ||
                        item?.ad_content
                    ) {
                        obj.splice(i, 1);
                    } else {
                        cleanJson(item);
                    }
                }
            } else {
                // 对象：直接置空广告相关字段
                if (obj.banner) obj.banner = [];
                if (obj.pop_window) obj.pop_window = null;
                if (obj.popup) obj.popup = null;
                if (obj.loan_entry) obj.loan_entry = null;
                if (obj.finance_entry) obj.finance_entry = null;
                if (obj.member_coupon_bar) obj.member_coupon_bar = [];
                if (obj.ad_card) obj.ad_card = null;
                if (obj.recommend_card) obj.recommend_card = [];
                if (obj.mine_grid_list) cleanJson(obj.mine_grid_list);
                if (obj.reward_pop) obj.reward_pop = null;
                if (obj.order_ad) obj.order_ad = null;
                if (obj.wallet_market) obj.wallet_market = [];
                if (obj.driver_ad_card) obj.driver_ad_card = null;

                // 递归遍历子属性
                for (const key in obj) {
                    cleanJson(obj[key]);
                }
            }
        };

        // 执行清洗
        cleanJson(jsonData);
        // 回写修改后的JSON响应体
        ctx.response.body = JSON.stringify(jsonData);
        return;
    }
}
