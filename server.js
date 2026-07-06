const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ==================== ĐƯỜNG DẪN FILE LƯU TRỮ ====================
const DATA_FILE = path.join(__dirname, 'data.json');
const PREDICTIONS_FILE = path.join(__dirname, 'predictions.json');
const DETAILED_STATS_FILE = path.join(__dirname, 'detailed_stats.json');

// ==================== BIẾN TOÀN CỤC ====================
let globalHistory = [];            // Lịch sử phiên (mới nhất ở đầu)
let predictionsLog = [];          // Lịch sử dự đoán

// Thống kê chi tiết (theo pattern, confidence, prediction)
let detailedStats = {
    byPattern: {
        'Đu Bệt': { total: 0, correct: 0, wrong: 0 },
        'Bẻ Bệt Rồng': { total: 0, correct: 0, wrong: 0 },
        'Cầu Nối 1-1': { total: 0, correct: 0, wrong: 0 },
        'Cầu 2-2': { total: 0, correct: 0, wrong: 0 },
        'Cầu 3-3': { total: 0, correct: 0, wrong: 0 },
        'Gãy 3-2': { total: 0, correct: 0, wrong: 0 },
        'Gãy 2-3': { total: 0, correct: 0, wrong: 0 },
        'Gãy 1-2-1': { total: 0, correct: 0, wrong: 0 },
        'Mẫu Lặp': { total: 0, correct: 0, wrong: 0 },
        'Vị cực đại': { total: 0, correct: 0, wrong: 0 },
        'Vị cực tiểu': { total: 0, correct: 0, wrong: 0 },
        'Vị bão hòa': { total: 0, correct: 0, wrong: 0 },
        'Vị cạn kiệt': { total: 0, correct: 0, wrong: 0 },
        'Vị ổn định': { total: 0, correct: 0, wrong: 0 },
        'Theo': { total: 0, correct: 0, wrong: 0 }
    },
    byConfidence: {
        '0-50': { total: 0, correct: 0, wrong: 0 },
        '51-60': { total: 0, correct: 0, wrong: 0 },
        '61-70': { total: 0, correct: 0, wrong: 0 },
        '71-80': { total: 0, correct: 0, wrong: 0 },
        '81-90': { total: 0, correct: 0, wrong: 0 },
        '91-100': { total: 0, correct: 0, wrong: 0 }
    },
    byPrediction: {
        'Tài': { total: 0, correct: 0, wrong: 0 },
        'Xỉu': { total: 0, correct: 0, wrong: 0 }
    },
    recentHistory: [],
    summary: {
        totalPredictions: 0,
        totalCorrect: 0,
        totalWrong: 0,
        accuracy: 0,
        bestStreak: 0,
        worstStreak: 0,
        currentStreak: 0,
        lastUpdated: null
    }
};

// Thống kê tổng quan
let stats = {
    total: 0,
    correct: 0,
    wrong: 0,
    last_prediction: null,
    start_time: null,
    history: [],
    total_predictions_made: 0,
    prediction_started: false,
    current_streak: 0,
    best_streak: 0,
    worst_streak: 0
};

// ==================== CLASS AI VIP (TX_LogicPen_V4) ====================
class TX_LogicPen_V4 {
    constructor() {
        this.error_streak = 0;
        this.last_prediction = null;
        this.history = [];
        this.last_pattern = null;
    }

    loadData(data) {
        this.history = [...data].sort((a, b) => (b.phien || 0) - (a.phien || 0));
    }

    _arr() {
        return this.history.map(s =>
            (s.ket_qua || '').toUpperCase().replace('XỈU', 'XIU').replace('TÀI', 'TAI')
        );
    }

    _points() {
        return this.history
            .filter(s => s.tong !== undefined && s.tong !== null)
            .map(s => s.tong);
    }

    cauSap(arr) {
        if (arr.length < 2) return null;
        let length = 1;
        for (let i = 1; i < arr.length; i++) {
            if (arr[i] === arr[0]) length++;
            else break;
        }
        if (length >= 2 && length <= 5) {
            return { pred: arr[0], conf: 72, type: "Đu Bệt", reason: `Bệt ${length} phiên` };
        }
        if (length >= 6) {
            return { pred: arr[0] === "TAI" ? "XIU" : "TAI", conf: 80, type: "Bẻ Bệt Rồng", reason: `Bệt dài ${length} → hồi` };
        }
        return null;
    }

    cauNoi(arr) {
        if (arr.length < 5) return null;
        for (let i = 0; i < 4; i++) {
            if (arr[i] === arr[i + 1]) return null;
        }
        return { pred: arr[0] === "TAI" ? "XIU" : "TAI", conf: 82, type: "Cầu Nối 1-1", reason: "Nhịp 1-1 ổn định" };
    }

    cauDoi(arr) {
        if (arr.length < 4) return null;
        if (arr[0] === arr[1] && arr[2] === arr[3] && arr[0] !== arr[2]) {
            return { pred: arr[2], conf: 78, type: "Cầu 2-2", reason: "AABB → B" };
        }
        if (arr.length >= 6 && arr[0] === arr[1] && arr[1] === arr[2] &&
            arr[3] === arr[4] && arr[4] === arr[5] && arr[0] !== arr[3]) {
            return { pred: arr[3], conf: 80, type: "Cầu 3-3", reason: "AAABBB → B" };
        }
        return null;
    }

    cauGay(arr) {
        if (arr.length >= 5 && arr[0] === arr[1] && arr[1] === arr[2] && arr[2] !== arr[3] && arr[3] === arr[4]) {
            return { pred: arr[3], conf: 74, type: "Gãy 3-2", reason: "AAABB → B" };
        }
        if (arr.length >= 5 && arr[0] === arr[1] && arr[1] !== arr[2] && arr[2] === arr[3] && arr[3] === arr[4]) {
            return { pred: arr[2], conf: 74, type: "Gãy 2-3", reason: "AABBB → B" };
        }
        if (arr.length >= 4 && arr[0] !== arr[1] && arr[1] === arr[2] && arr[2] !== arr[3] && arr[0] === arr[3]) {
            return { pred: arr[1], conf: 72, type: "Gãy 1-2-1", reason: "ABBA → B" };
        }
        return null;
    }

    phatHienMauLap(arr) {
        if (arr.length < 6) return null;
        for (let len = 2; len <= 4; len++) {
            let pattern = arr.slice(0, len);
            for (let i = len; i < arr.length - len; i++) {
                let sub = arr.slice(i, i + len);
                if (JSON.stringify(sub) === JSON.stringify(pattern) && arr[i - 1]) {
                    return { pred: arr[i - 1], conf: 88, type: "Mẫu Lặp", reason: `Mẫu "${pattern.join(',')}"` };
                }
            }
        }
        return null;
    }

    duDoanVi() {
        const points = this._points();
        if (points.length < 5) return null;
        const last = points[0], prev = points[1];
        const slice = points.slice(0, 5);
        const avg = slice.reduce((a, b) => a + b, 0) / slice.length;

        if (last >= 15) return { pred: "XIU", conf: 75, type: "Vị cực đại", reason: `Điểm ${last} → hồi Xỉu` };
        if (last <= 5) return { pred: "TAI", conf: 75, type: "Vị cực tiểu", reason: `Điểm ${last} → hồi Tài` };
        if (avg > 11 && last > prev) return { pred: "XIU", conf: 68, type: "Vị bão hòa", reason: "Đà tăng chạm ngưỡng" };
        if (avg < 10 && last < prev) return { pred: "TAI", conf: 68, type: "Vị cạn kiệt", reason: "Đà giảm chạm đáy" };
        if (avg >= 11 && last >= 11 && last <= 13) return { pred: "TAI", conf: 65, type: "Vị ổn định", reason: "Duy trì Tài nhẹ" };
        if (avg <= 9 && last >= 7 && last <= 9) return { pred: "XIU", conf: 65, type: "Vị ổn định", reason: "Duy trì Xỉu nhẹ" };
        return null;
    }

    tongHopDuDoan() {
        const arr = this._arr();
        if (arr.length < 2) return null;
        const result = this.phatHienMauLap(arr) || this.cauNoi(arr) || this.cauDoi(arr) ||
            this.cauGay(arr) || this.cauSap(arr) || this.duDoanVi() ||
            { pred: arr[0], conf: 55, type: "Theo", reason: "Bám phiên cuối" };

        if (result) {
            this.last_pattern = result.type;
        }
        return result;
    }

    apDungDaoChieu(p) {
        if (!p || this.history.length < 1) return p;
        const currentResult = this._arr()[0];
        if (this.error_streak >= 2 && this.last_prediction && this.last_prediction !== currentResult) {
            return {
                ...p,
                pred: p.pred === "TAI" ? "XIU" : "TAI",
                conf: Math.min(88, p.conf + 10),
                reason: `🔄 Đảo: ${p.reason}`
            };
        }
        return p;
    }

    predict(data) {
        this.loadData(data);
        let result = this.tongHopDuDoan();
        if (result) result = this.apDungDaoChieu(result);
        else result = { pred: this._arr()[0] || "TAI", conf: 50, type: "Theo", reason: "Không đủ dữ liệu" };

        this.last_prediction = result.pred;
        return result;
    }

    updateStatus(actual) {
        if (this.last_prediction) {
            const a = actual.toUpperCase().replace('XỈU', 'XIU').replace('TÀI', 'TAI');
            if (this.last_prediction === a) this.error_streak = 0;
            else this.error_streak++;
        }
    }
}

const predictor = new TX_LogicPen_V4();

// ==================== HELPER FUNCTIONS ====================
function vnNow() {
    return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function loadHistory() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const content = fs.readFileSync(DATA_FILE, 'utf-8');
            const data = JSON.parse(content);
            return data.history || [];
        }
    } catch (e) {
        console.error(`Lỗi đọc file lịch sử: ${e.message}`);
    }
    return [];
}

function loadDetailedStats() {
    try {
        if (fs.existsSync(DETAILED_STATS_FILE)) {
            const content = fs.readFileSync(DETAILED_STATS_FILE, 'utf-8');
            return JSON.parse(content);
        }
    } catch (e) {
        console.error(`Lỗi đọc file thống kê chi tiết: ${e.message}`);
    }
    return detailedStats;
}

function saveDetailedStats() {
    const dir = path.dirname(DETAILED_STATS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    detailedStats.summary.totalPredictions = stats.total;
    detailedStats.summary.totalCorrect = stats.correct;
    detailedStats.summary.totalWrong = stats.wrong;
    detailedStats.summary.accuracy = stats.total > 0 ? (stats.correct / stats.total * 100) : 0;
    detailedStats.summary.bestStreak = stats.best_streak;
    detailedStats.summary.worstStreak = stats.worst_streak;
    detailedStats.summary.currentStreak = stats.current_streak;
    detailedStats.summary.lastUpdated = vnNow();

    fs.writeFileSync(DETAILED_STATS_FILE, JSON.stringify(detailedStats, null, 2));
}

function saveHistory(history) {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const limitedHistory = history.slice(-100000); // Giới hạn 100k phiên
    fs.writeFileSync(DATA_FILE, JSON.stringify({
        history: limitedHistory,
        total_sessions: limitedHistory.length,
        last_updated: vnNow()
    }, null, 2));
    console.log(`💾 Đã lưu ${limitedHistory.length} phiên dữ liệu.`);
}

function savePredictions() {
    fs.writeFileSync(PREDICTIONS_FILE, JSON.stringify(predictionsLog, null, 2));
}

function updateDetailedStats(prediction, actual, pattern, confidence, correct) {
    if (pattern && detailedStats.byPattern[pattern]) {
        detailedStats.byPattern[pattern].total++;
        if (correct) detailedStats.byPattern[pattern].correct++;
        else detailedStats.byPattern[pattern].wrong++;
    }

    let confRange = '0-50';
    if (confidence > 50 && confidence <= 60) confRange = '51-60';
    else if (confidence > 60 && confidence <= 70) confRange = '61-70';
    else if (confidence > 70 && confidence <= 80) confRange = '71-80';
    else if (confidence > 80 && confidence <= 90) confRange = '81-90';
    else if (confidence > 90) confRange = '91-100';

    if (detailedStats.byConfidence[confRange]) {
        detailedStats.byConfidence[confRange].total++;
        if (correct) detailedStats.byConfidence[confRange].correct++;
        else detailedStats.byConfidence[confRange].wrong++;
    }

    const predKey = prediction; // đã chuẩn hóa "Tài"/"Xỉu"
    if (detailedStats.byPrediction[predKey]) {
        detailedStats.byPrediction[predKey].total++;
        if (correct) detailedStats.byPrediction[predKey].correct++;
        else detailedStats.byPrediction[predKey].wrong++;
    }
}

function updateStreak(correct) {
    if (correct) {
        stats.current_streak++;
        if (stats.current_streak > stats.best_streak) stats.best_streak = stats.current_streak;
    } else {
        if (stats.current_streak < stats.worst_streak) stats.worst_streak = stats.current_streak;
        stats.current_streak = 0;
    }
}

// ==================== THU THẬP DỮ LIỆU ====================
let isCollecting = false;
const TARGET_SAMPLES = 100000;

async function fetchLatest() {
    try {
        const res = await axios.get('https://apisunwinhistory.onrender.com/api/tx', { timeout: 5000 });
        return res.data;
    } catch (e) {
        console.error('Lỗi fetch API:', e.message);
        return null;
    }
}

function processNewSession(session) {
    if (!session) return;
    // Tránh trùng lặp
    if (globalHistory.some(s => s.phien === session.phien)) return;

    // Thêm vào đầu mảng (mới nhất ở đầu)
    globalHistory.unshift(session);
    if (globalHistory.length > TARGET_SAMPLES) globalHistory.pop(); // giữ 100k

    // Cập nhật predictor
    predictor.loadData(globalHistory);

    // Lưu lịch sử
    saveHistory(globalHistory);

    // Kiểm tra xem có dự đoán nào cho phiên này không
    checkPredictionResult(session);

    console.log(`📥 Phiên ${session.phien} | KQ: ${session.ket_qua} | Tổng: ${globalHistory.length}`);
}

async function startCollection() {
    if (isCollecting) return;
    isCollecting = true;
    console.log(`🔄 Bắt đầu thu thập dữ liệu (hiện có ${globalHistory.length} phiên)...`);

    const interval = setInterval(async () => {
        if (globalHistory.length >= TARGET_SAMPLES) {
            clearInterval(interval);
            isCollecting = false;
            console.log('✅ Đã đủ 100.000 phiên, dừng thu thập.');
            return;
        }
        const session = await fetchLatest();
        if (session) processNewSession(session);
    }, 1500); // 1.5 giây/lần để không quá tải API
}

// ==================== DỰ ĐOÁN & KIỂM TRA KẾT QUẢ ====================
function predictNext() {
    if (globalHistory.length < 10) return null;

    const result = predictor.predict(globalHistory);
    if (!result) return null;

    const latestPhien = globalHistory[0].phien; // phiên mới nhất
    const predictedPhien = latestPhien + 1;

    const duDoan = result.pred === 'TAI' ? 'Tài' : 'Xỉu';

    // Tạo bản ghi dự đoán
    const predictionEntry = {
        phien_hien_tai: latestPhien,
        phien_du_doan: predictedPhien,
        du_doan: duDoan,
        do_tin_cay: result.conf,
        pattern_used: result.type,
        reason: result.reason,
        thoi_gian_du_doan: vnNow(),
        ket_qua: null,
        ket_qua_dung_sai: null
    };

    // Tránh trùng lặp dự đoán cho cùng phiên
    const existing = predictionsLog.find(p => p.phien_du_doan === predictedPhien);
    if (!existing) {
        predictionsLog.push(predictionEntry);
        stats.total_predictions_made++;
        stats.prediction_started = true;
        savePredictions();
    }

    return predictionEntry;
}

function checkPredictionResult(session) {
    const phien = session.phien;
    const actual = session.ket_qua; // "Tài" hoặc "Xỉu"

    // Tìm dự đoán chưa có kết quả cho phiên này
    const pending = predictionsLog.find(p => p.phien_du_doan === phien && p.ket_qua === null);
    if (!pending) return;

    pending.ket_qua = actual;
    const correct = pending.du_doan === actual;
    pending.ket_qua_dung_sai = correct ? '✅ Đúng' : '❌ Sai';

    // Cập nhật thống kê
    stats.total++;
    if (correct) stats.correct++;
    else stats.wrong++;

    updateStreak(correct);
    updateDetailedStats(pending.du_doan, actual, pending.pattern_used, pending.do_tin_cay, correct);

    // Cập nhật trạng thái cho predictor
    predictor.updateStatus(actual);

    // Lưu file
    savePredictions();
    saveDetailedStats();
    console.log(`🎯 Dự đoán phiên ${phien}: ${pending.du_doan} → ${actual} → ${pending.ket_qua_dung_sai}`);
}

// ==================== KHỞI TẠO DỮ LIỆU BAN ĐẦU ====================
function initData() {
    globalHistory = loadHistory();
    detailedStats = loadDetailedStats();
    if (fs.existsSync(PREDICTIONS_FILE)) {
        predictionsLog = JSON.parse(fs.readFileSync(PREDICTIONS_FILE, 'utf-8'));
    }

    if (globalHistory.length > 0) {
        predictor.loadData(globalHistory);
        stats.total = detailedStats.summary.totalPredictions || 0;
        stats.correct = detailedStats.summary.totalCorrect || 0;
        stats.wrong = detailedStats.summary.totalWrong || 0;
        stats.current_streak = detailedStats.summary.currentStreak || 0;
        stats.best_streak = detailedStats.summary.bestStreak || 0;
        stats.worst_streak = detailedStats.summary.worstStreak || 0;
        stats.total_predictions_made = predictionsLog.length;
        if (stats.total > 0) stats.prediction_started = true;
    }
    stats.start_time = vnNow();
}

// ==================== ENDPOINTS ====================
app.get('/', (req, res) => {
    res.send(`
        <h1>🎰 SunWin AI Predictor VIP</h1>
        <ul>
            <li>📊 Tổng phiên đã thu thập: <b>${globalHistory.length}</b></li>
            <li><a href="/dudoan">/dudoan</a> - Dự đoán phiên tiếp theo</li>
            <li><a href="/check/dudoan">/check/dudoan</a> - Lịch sử dự đoán</li>
            <li><a href="/giaodien/dungsai">/giaodien/dungsai</a> - Giao diện thống kê</li>
            <li><button onclick="fetch('/thu-thap',{method:'POST'})">Bắt đầu thu thập 100k phiên</button></li>
        </ul>
    `);
});

app.post('/thu-thap', (req, res) => {
    if (globalHistory.length >= TARGET_SAMPLES) {
        return res.json({ message: 'Đã đủ 100.000 phiên.' });
    }
    startCollection();
    res.json({ message: 'Bắt đầu thu thập...', current: globalHistory.length });
});

app.get('/dudoan', (req, res) => {
    if (globalHistory.length < 10) {
        return res.json({ error: 'Cần ít nhất 10 phiên để dự đoán.' });
    }
    const pred = predictNext();
    if (!pred) return res.json({ error: 'Không thể đưa ra dự đoán.' });

    const latest = globalHistory[0]; // phiên mới nhất
    res.json({
        ket_qua: latest.ket_qua,
        phien: latest.phien,
        thoi_gian: latest.thoi_gian,
        tong: latest.tong,
        xuc_xac_1: latest.xuc_xac_1,
        xuc_xac_2: latest.xuc_xac_2,
        xuc_xac_3: latest.xuc_xac_3,
        phien_hien_tai: latest.phien,
        phien_du_doan: pred.phien_du_doan,
        du_doan: pred.du_doan,
        do_tin_cay: pred.do_tin_cay
    });
});

app.get('/check/dudoan', (req, res) => {
    res.json(predictionsLog.slice(-200)); // 200 dự đoán gần nhất
});

app.get('/giaodien/dungsai', (req, res) => {
    const list = predictionsLog.slice().reverse();
    let rows = '';
    list.forEach(p => {
        const cls = p.ket_qua_dung_sai === '✅ Đúng' ? 'green' : (p.ket_qua_dung_sai === '❌ Sai' ? 'red' : '');
        rows += `<tr>
            <td>${p.phien_du_doan}</td>
            <td>${p.du_doan}</td>
            <td>${p.do_tin_cay}%</td>
            <td>${p.pattern_used || ''}</td>
            <td>${p.ket_qua || '⏳'}</td>
            <td style="color:${cls};font-weight:bold">${p.ket_qua_dung_sai || '⏳'}</td>
        </tr>`;
    });

    const acc = stats.total > 0 ? (stats.correct / stats.total * 100).toFixed(2) : '0.00';
    res.send(`
    <html><head><meta charset="UTF-8"><title>Lịch sử dự đoán</title>
    <style>
        body { font-family: Arial; padding: 20px; background: #f5f5f5; }
        .stats-box { background: white; padding: 15px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 5px rgba(0,0,0,0.1); }
        table { width: 100%; border-collapse: collapse; background: white; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
        th, td { border: 1px solid #ddd; padding: 12px; text-align: center; }
        th { background: #2c3e50; color: white; }
    </style></head><body>
        <h2>📊 Kết quả dự đoán Tài/Xỉu</h2>
        <div class="stats-box">
            <b>📦 Phiên đã thu thập:</b> ${globalHistory.length} |
            <b>🎯 Tổng dự đoán:</b> ${stats.total} |
            <b>✅ Đúng:</b> ${stats.correct} | <b>❌ Sai:</b> ${stats.wrong} |
            <b>📈 Tỉ lệ thắng:</b> ${acc}% |
            <b>🔥 Streak tốt nhất:</b> ${stats.best_streak} |
            <b>❄ Streak tệ nhất:</b> ${stats.worst_streak}
        </div>
        <table>
            <tr><th>Phiên</th><th>Dự đoán</th><th>Độ tin cậy</th><th>Pattern</th><th>Kết quả</th><th>Đúng/Sai</th></tr>
            ${rows}
        </table>
    </body></html>`);
});

// ==================== KHỞI ĐỘNG SERVER ====================
initData();

// Tự động bắt đầu thu thập nếu chưa đủ 100k phiên
if (globalHistory.length < TARGET_SAMPLES) {
    startCollection();
}

app.listen(PORT, () => {
    console.log(`🚀 SunWin AI VIP đang chạy tại http://localhost:${PORT}`);
    console.log(`📦 Dữ liệu hiện có: ${globalHistory.length} phiên.`);
});