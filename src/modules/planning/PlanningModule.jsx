import { useState, useEffect, useMemo, useCallback } from "react";
import { useParams } from "react-router-dom";
import { Save, Edit2, X, GripHorizontal, Calendar, Users, Boxes, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/format";

const MONTHS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];

export default function PlanningDashboard() {
  const { projectId } = useParams();
  const [loading, setLoading] = useState(true);
  const [database, setDatabase] = useState(null);
  const [totalMonths, setTotalMonths] = useState(10);
  const [tasks, setTasks] = useState([]);
  const [editingTask, setEditingTask] = useState(null);
  const [draggedTask, setDraggedTask] = useState(null);
  const [saving, setSaving] = useState(false);

  // Load data with fallback
  useEffect(() => {
    (async () => {
      try {
        if (!window.storage) return;

        // Try multiple keys where M2 might have saved data
        const keysToTry = [
          "module2:database",
          "module2:latest",
          "m2:database",
          "database",
          "cong_tac_list",
        ];

        let dbLoaded = false;
        for (const key of keysToTry) {
          try {
            const raw = await window.storage.get(key);
            if (raw?.value) {
              const parsed = JSON.parse(raw.value);
              // Check if it has the expected structure
              if (parsed?.cong_tac_list || parsed?.ct_list || parsed?.tasks) {
                setDatabase(parsed);
                dbLoaded = true;
                console.log(`[M3] Loaded M2 data from key: ${key}`);
                break;
              }
            }
          } catch (e) {
            // Try next key
          }
        }

        if (!dbLoaded) {
          console.log("[M3] M2 data not found in any storage key");
        }

        // Load M3 schedule if exists
        const schedRaw = await window.storage.get("module3:planning");
        if (schedRaw?.value) {
          const sched = JSON.parse(schedRaw.value);
          setTotalMonths(sched.totalMonths || 10);
          if (sched.tasks?.length) setTasks(sched.tasks);
        }
      } catch (e) {
        console.error("[load]", e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Auto-generate tasks
  useEffect(() => {
    if (!tasks.length && database?.cong_tac_list) {
      const generated = generateTasks(database.cong_tac_list, totalMonths);
      setTasks(generated);
    }
  }, [database, totalMonths, tasks.length]);

  const connectM2 = useCallback(async () => {
    if (!window.storage) return;
    try {
      setSaving(true);
      let foundData = null;

      // Try multiple keys
      const keysToTry = [
        "module2:database",
        "module2:latest",
        "m2:database",
        "database",
        "cong_tac_list",
      ];

      for (const key of keysToTry) {
        try {
          const raw = await window.storage.get(key);
          if (raw?.value) {
            const parsed = JSON.parse(raw.value);
            if (parsed?.cong_tac_list || parsed?.ct_list || parsed?.tasks) {
              foundData = parsed;
              console.log(`[connectM2] Found M2 data at key: ${key}`);
              break;
            }
          }
        } catch (e) {
          // Try next
        }
      }

      if (foundData) {
        setDatabase(foundData);
        // Generate tasks immediately
        const generated = generateTasks(foundData.cong_tac_list || foundData.ct_list || [], totalMonths);
        setTasks(generated);
        alert("✅ Kết nối M2 thành công! Dữ liệu đã được tải.");
      } else {
        alert("❌ Không tìm thấy dữ liệu M2 trong storage. Kiểm tra M2 đã lưu chưa?");
      }
    } catch (e) {
      console.error("[connectM2]", e);
      alert("❌ Lỗi khi kết nối M2: " + e.message);
    } finally {
      setSaving(false);
    }
  }, [totalMonths]);

  const save = useCallback(async () => {
    if (!window.storage || !database) return;
    setSaving(true);
    try {
      const totalQty = database.cong_tac_list.reduce((s, t) => s + (t.khoi_luong || 0), 0);
      const payload = {
        totalMonths,
        totalQty,
        tasks,
        generatedAt: new Date().toISOString(),
      };
      await window.storage.set("module3:planning", JSON.stringify(payload));
      setTimeout(() => setSaving(false), 800);
    } catch (e) {
      console.error("[save]", e);
      setSaving(false);
    }
  }, [tasks, totalMonths, database]);

  if (loading) return <LoadingState />;

  // Show full UI even without M2 data — just show notice
  const hasDatabaseData = database?.cong_tac_list?.length > 0;
  const totalQty = hasDatabaseData ? database.cong_tac_list.reduce((s, t) => s + (t.khoi_luong || 0), 0) : 0;
  const progress = tasks.reduce((s, t) => s + (t.progress || 0), 0) / Math.max(1, tasks.length);

  return (
    <div className="w-full min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <Header
        totalQty={totalQty}
        donVi={hasDatabaseData ? database.cong_tac_list[0]?.don_vi : "đơn vị"}
        totalMonths={totalMonths}
        setTotalMonths={setTotalMonths}
        progress={progress}
        onSave={save}
        onConnectM2={connectM2}
        saving={saving}
        hasData={hasDatabaseData}
      />

      <div className="px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8 cpm-fade-in">
          <StatCard icon="📊" label="Tiến độ chung" value={`${Math.round(progress * 100)}%`} />
          <StatCard icon="🔧" label="Công tác hoạt động" value={`${tasks.filter((t) => t.progress > 0 && t.progress < 100).length}/${tasks.length}`} />
          <StatCard icon="👥" label="Nhân công/tháng" value={`${estimateWorkers(tasks, totalMonths)}`} />
          <StatCard icon="📈" label="Thực tế" value="—" sub="từ M5" />
        </div>

        {/* Gantt */}
        <GanttSection tasks={tasks} totalMonths={totalMonths} onTaskClick={(id) => setEditingTask(tasks.find((t) => t.id === id))} />

        {/* Resource Allocation */}
        <ResourceSection tasks={tasks} totalMonths={totalMonths} />

        {/* Edit Modal */}
        {editingTask && (
          <EditTaskModal
            task={editingTask}
            totalMonths={totalMonths}
            onSave={(updated) => {
              setTasks(tasks.map((t) => (t.id === updated.id ? updated : t)));
              setEditingTask(null);
            }}
            onClose={() => setEditingTask(null)}
          />
        )}
      </div>
    </div>
  );
}

function Header({ totalQty, donVi, totalMonths, setTotalMonths, progress, onSave, onConnectM2, saving, hasData }) {
  return (
    <div className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur">
      <div className="px-6 py-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-orange-400 to-red-500 bg-clip-text text-transparent">
              Dashboard Tiến độ
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {totalQty > 0 ? `${fmt(totalQty)} ${donVi || "đơn vị"}` : "Chưa kết nối M2"} • Kế hoạch chi tiết theo tháng
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!hasData && (
              <button
                onClick={onConnectM2}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-semibold bg-gradient-to-r from-blue-600 to-cyan-600 text-white hover:shadow-lg hover:shadow-blue-500/30 transition-all"
              >
                🔗 Kết nối M2
              </button>
            )}

            <div className="text-right">
              <label className="text-xs uppercase tracking-wider text-zinc-500 font-semibold block">Thời gian dự án</label>
              <input
                type="number"
                value={totalMonths}
                onChange={(e) => setTotalMonths(Math.max(1, parseInt(e.target.value) || 1))}
                className="mt-2 w-24 px-3 py-2 text-xl font-bold bg-gradient-to-br from-zinc-900 to-zinc-950 border border-orange-500/30 rounded-lg text-orange-400 focus:border-orange-500/60 focus:outline-none transition-colors"
                min="1"
              />
            </div>

            <button
              onClick={onSave}
              disabled={saving}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold transition-all",
                saving
                  ? "bg-zinc-800 text-zinc-600"
                  : "bg-gradient-to-r from-orange-500 to-red-600 text-white hover:shadow-lg hover:shadow-orange-500/30"
              )}
            >
              <Save size={16} />
              {saving ? "Đang lưu…" : "Lưu kế hoạch"}
            </button>
          </div>
        </div>

        {!hasData && (
          <div className="mb-3 p-2.5 rounded-lg bg-yellow-500/10 border border-yellow-500/30 flex items-start gap-2">
            <AlertCircle size={16} className="text-yellow-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-yellow-200">
              <span className="font-semibold">⚠️ Chưa kết nối M2:</span> Bấm nút "🔗 Kết nối M2" ← để tải dữ liệu từ M2 ngay
            </div>
          </div>
        )}

        {/* Progress bar */}
        <div className="mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-zinc-400">Tiến độ tổng thể</span>
            <span className="text-xs font-bold text-orange-400">{Math.round(progress * 100)}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-zinc-800/60 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-orange-500 via-red-500 to-pink-500 transition-all duration-500 cpm-pulse"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function GanttSection({ tasks, totalMonths, onTaskClick }) {
  const colors = [
    "from-orange-500 to-orange-600",
    "from-amber-500 to-amber-600",
    "from-yellow-500 to-yellow-600",
    "from-lime-500 to-lime-600",
    "from-green-500 to-green-600",
    "from-cyan-500 to-cyan-600",
    "from-blue-500 to-blue-600",
    "from-purple-500 to-purple-600",
    "from-pink-500 to-pink-600",
  ];

  if (tasks.length === 0) {
    return (
      <section className="mb-10 cpm-fade-in" style={{ animationDelay: "0.1s" }}>
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Calendar size={18} className="text-orange-400" />
          Timeline công tác (Gantt)
        </h2>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-8 text-center">
          <p className="text-sm text-zinc-500">Chưa có dữ liệu công tác từ M2. Sau khi M2 lưu dữ liệu, Gantt sẽ tự động sinh.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="mb-10 cpm-fade-in" style={{ animationDelay: "0.1s" }}>
      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Calendar size={18} className="text-orange-400" />
        Timeline công tác (Gantt)
      </h2>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 overflow-hidden">
        {/* Headers */}
        <div className="flex sticky top-20 z-10 bg-zinc-900 border-b border-zinc-800">
          <div className="w-56 px-4 py-3 text-xs font-semibold text-zinc-400 uppercase tracking-wider border-r border-zinc-800 bg-zinc-950/60 flex-shrink-0" />
          {Array.from({ length: totalMonths }).map((_, i) => (
            <div key={i} className="w-20 px-1.5 py-2.5 text-center text-xs font-bold text-orange-400 border-r border-zinc-800/40 flex-shrink-0">
              {MONTHS[i]}
            </div>
          ))}
        </div>

        {/* Rows */}
        <div>
          {tasks.map((task, idx) => {
            const colorGradient = colors[idx % colors.length];
            const duration = task.end_month - task.start_month + 1;

            return (
              <div
                key={task.id}
                className="flex border-b border-zinc-800/40 hover:bg-zinc-900/60 transition-all duration-200 cursor-pointer group"
                onClick={() => onTaskClick(task.id)}
              >
                {/* Task info */}
                <div className="w-56 px-4 py-3 border-r border-zinc-800/60 bg-zinc-950/40 flex-shrink-0">
                  <div className="font-semibold text-zinc-100 text-sm">{task.ma_ct}</div>
                  <div className="text-xs text-zinc-500 truncate">{task.ten_ct}</div>
                  <div className="flex items-center gap-1 mt-1">
                    <span className="text-[10px] text-zinc-600">{fmt(task.khoi_luong)} {task.don_vi}</span>
                    <span className="text-[10px] text-zinc-700">•</span>
                    <span className="text-[10px] text-zinc-600">{task.progress}%</span>
                  </div>
                </div>

                {/* Gantt bars */}
                <div className="flex flex-1 items-center">
                  {Array.from({ length: totalMonths }).map((_, monthIdx) => {
                    const monthNum = monthIdx + 1;
                    const isActive = monthNum >= task.start_month && monthNum <= task.end_month;

                    return (
                      <div key={monthIdx} className="w-20 px-1.5 py-3 flex-shrink-0 flex items-center justify-center border-r border-zinc-800/30">
                        {isActive && (
                          <div
                            className={cn(
                              "h-5 rounded-md bg-gradient-to-r transition-all group-hover:h-7 group-hover:shadow-lg group-hover:shadow-orange-500/40",
                              colorGradient
                            )}
                            style={{ width: "90%" }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function ResourceSection({ tasks, totalMonths }) {
  return (
    <section className="cpm-fade-in" style={{ animationDelay: "0.2s" }}>
      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Users size={18} className="text-green-400" />
        Phân bổ tài nguyên theo tháng
      </h2>

      <div className="grid grid-cols-1 gap-6">
        {/* Nhân công */}
        <ResourceTable
          title="👥 Nhân công"
          tasks={tasks}
          totalMonths={totalMonths}
          type="nhon_cong"
          unit="người"
        />

        {/* Máy xe */}
        <ResourceTable
          title="🚗 Máy móc & Xe"
          tasks={tasks}
          totalMonths={totalMonths}
          type="may_xe"
          unit="chiếc"
        />

        {/* Vật liệu */}
        <ResourceTable
          title="📦 Vật liệu"
          tasks={tasks}
          totalMonths={totalMonths}
          type="vat_lieu"
          unit="đơn vị"
        />
      </div>

      <div className="mt-6 p-4 rounded-lg border border-zinc-800/60 bg-zinc-900/30 flex items-start gap-3">
        <AlertCircle size={16} className="text-blue-400 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-zinc-400">
          <span className="font-semibold text-zinc-300">💡 Tip:</span> Nhấn vào hàng công tác để sửa lịch bắt đầu/kết thúc, hoặc nhập nhân công/máy/vật liệu cụ thể.
        </p>
      </div>
    </section>
  );
}

function ResourceTable({ title, tasks, totalMonths, type, unit }) {
  const months = Array.from({ length: totalMonths }, (_, i) => i + 1);
  const [expanded, setExpanded] = useState(false);

  // Group resources by month
  const monthData = {};
  months.forEach((m) => {
    monthData[m] = [];
  });

  tasks.forEach((task) => {
    if (task[type]) {
      task[type].forEach((res) => {
        if (monthData[res.month]) {
          monthData[res.month].push({ ...res, taskId: task.id, taskName: task.ma_ct });
        }
      });
    }
  });

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between py-2 hover:bg-zinc-900/40 rounded transition-colors"
      >
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-zinc-600">{expanded ? "▼" : "▶"}</span>
      </button>

      {expanded && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-zinc-800/60 text-zinc-500">
                <th className="px-2 py-2 text-left font-semibold">Nguồn</th>
                {months.map((m) => (
                  <th key={m} className="px-1.5 py-2 text-center font-semibold min-w-16">
                    {MONTHS[m - 1]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Placeholder row showing example */}
              <tr className="border-b border-zinc-800/40 hover:bg-zinc-900/40 transition-colors">
                <td className="px-2 py-2 text-zinc-500">Tổng cộng</td>
                {months.map((m) => (
                  <td key={m} className="px-1.5 py-2 text-center text-zinc-400">
                    {monthData[m].length > 0 ? (
                      <span className="inline-block px-1.5 py-0.5 bg-zinc-800 rounded text-[10px] font-semibold">
                        {monthData[m].reduce((s, r) => s + (r.so_luong || 0), 0)} {unit}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                ))}
              </tr>

              {/* Detail rows */}
              {tasks.filter((t) => t[type]?.length > 0).map((task) => (
                <tr key={task.id} className="border-b border-zinc-800/40 text-zinc-600 hover:bg-zinc-900/30 transition-colors text-[11px]">
                  <td className="px-2 py-1.5 truncate">{task.ma_ct}</td>
                  {months.map((m) => {
                    const res = task[type]?.find((r) => r.month === m);
                    return (
                      <td key={m} className="px-1.5 py-1.5 text-center">
                        {res ? (
                          <span className="inline-block px-1 py-0.5 bg-blue-500/20 text-blue-400 rounded text-[9px] font-semibold">
                            {res.so_luong}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EditTaskModal({ task, totalMonths, onSave, onClose }) {
  const [start, setStart] = useState(task.start_month);
  const [end, setEnd] = useState(task.end_month);
  const [progress, setProgress] = useState(task.progress || 0);

  const handleSave = () => {
    onSave({
      ...task,
      start_month: Math.max(1, Math.min(start, totalMonths)),
      end_month: Math.min(totalMonths, Math.max(end, start)),
      progress: Math.min(100, Math.max(0, progress)),
    });
  };

  return (
    <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-lg border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950 shadow-2xl p-6 cpm-fade-in">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-bold text-orange-400">{task.ma_ct}</h2>
            <p className="text-sm text-zinc-500 mt-1">{task.ten_ct}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-zinc-800 transition-colors">
            <X size={18} className="text-zinc-500" />
          </button>
        </div>

        <div className="space-y-4 mb-6">
          {/* Timeline */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs uppercase tracking-wider text-zinc-500 font-semibold block mb-2">Tháng bắt đầu</label>
              <div className="relative">
                <input
                  type="number"
                  value={start}
                  onChange={(e) => setStart(Math.max(1, parseInt(e.target.value) || 1))}
                  min="1"
                  max={totalMonths}
                  className="w-full px-3 py-2.5 text-lg font-bold bg-zinc-950 border border-orange-500/30 rounded-lg text-orange-400 focus:border-orange-500/60 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-600">/ {totalMonths}</span>
              </div>
            </div>

            <div>
              <label className="text-xs uppercase tracking-wider text-zinc-500 font-semibold block mb-2">Tháng kết thúc</label>
              <div className="relative">
                <input
                  type="number"
                  value={end}
                  onChange={(e) => setEnd(Math.min(totalMonths, parseInt(e.target.value) || 1))}
                  min="1"
                  max={totalMonths}
                  className="w-full px-3 py-2.5 text-lg font-bold bg-zinc-950 border border-orange-500/30 rounded-lg text-orange-400 focus:border-orange-500/60 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-600">/ {totalMonths}</span>
              </div>
            </div>

            <div>
              <label className="text-xs uppercase tracking-wider text-zinc-500 font-semibold block mb-2">Tiến độ (%)</label>
              <div className="relative">
                <input
                  type="number"
                  value={progress}
                  onChange={(e) => setProgress(Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
                  min="0"
                  max="100"
                  className="w-full px-3 py-2.5 text-lg font-bold bg-zinc-950 border border-green-500/30 rounded-lg text-green-400 focus:border-green-500/60 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-600">%</span>
              </div>
            </div>
          </div>

          {/* Duration info */}
          <div className="p-3 rounded-lg bg-zinc-800/40 border border-zinc-800 text-sm">
            <p className="text-zinc-400">
              Thời lượng: <span className="font-semibold text-zinc-200">{end - start + 1} tháng</span> ({start === end ? "1 tháng" : `T${start}–T${end}`})
            </p>
          </div>

          {/* Resource allocation hint */}
          <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-sm">
            <p className="text-blue-300 text-xs">💡 <span className="font-semibold">Phân bổ nhân công/máy:</span> Sẽ được thêm trong phiên bản tiếp theo. Hiện tại bạn có thể edit timeline ở đây.</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg hover:bg-zinc-800 transition-colors text-zinc-400">
            Hủy
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-orange-500 to-red-600 text-white font-semibold hover:shadow-lg hover:shadow-orange-500/30 transition-all"
          >
            <Save size={16} /> Lưu thay đổi
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, sub }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950 px-4 py-3 hover:border-zinc-700 transition-colors">
      <div className="text-2xl font-bold">{icon}</div>
      <div className="text-sm font-semibold text-zinc-200 mt-2">{value}</div>
      <div className="text-xs uppercase tracking-wider text-zinc-500 mt-1">{label}</div>
      {sub && <div className="text-[10px] text-zinc-600 mt-1">{sub}</div>}
    </div>
  );
}

function generateTasks(cong_tacs, months) {
  const totalQty = cong_tacs.reduce((s, t) => s + (t.khoi_luong || 0), 0);
  if (totalQty === 0) return [];

  const tasks = [];
  let accumulated = 0;

  cong_tacs.forEach((ct, idx) => {
    const qty = ct.khoi_luong || 0;
    const ratio = qty / totalQty;
    const durationMonths = Math.max(1, Math.round(ratio * months));
    const startMonth = Math.ceil((accumulated / totalQty) * months) + 1;
    const endMonth = Math.min(startMonth + durationMonths - 1, months);

    tasks.push({
      id: `task-${idx}`,
      ma_ct: ct.ma_ct,
      ten_ct: ct.ten_ct,
      khoi_luong: qty,
      don_vi: ct.don_vi,
      start_month: startMonth,
      end_month: endMonth,
      progress: 0,
      nhon_cong: [],
      may_xe: [],
      vat_lieu: [],
    });

    accumulated += qty;
  });

  return tasks;
}

function LoadingState() {
  return <div className="flex items-center justify-center py-32 text-zinc-500">Đang tải dashboard…</div>;
}

function EmptyState() {
  return (
    <div className="flex items-center justify-center py-32">
      <div className="text-center">
        <h2 className="text-xl font-semibold text-zinc-200">Chưa có dữ liệu</h2>
        <p className="text-sm text-zinc-500 mt-2">Hoàn thành M2 (Cơ sở dữ liệu) trước</p>
      </div>
    </div>
  );
}

function estimateWorkers(tasks, totalMonths) {
  if (!tasks.length) return "—";
  const avg = tasks.reduce((s, t) => s + (t.nhon_cong?.length || 2), 0) / tasks.length;
  return `${Math.ceil(avg)} người`;
}
