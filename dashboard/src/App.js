import React, { useState, useEffect, useCallback } from 'react';

/* ─── service configuration ─── */
const SERVICES = [
  {
    name: 'user-service',
    icon: '👤',
    description: 'Manages user accounts & authentication',
    baseUrl: process.env.REACT_APP_USER_SERVICE_URL || 'http://localhost:5001',
  },
  {
    name: 'product-service',
    icon: '📦',
    description: 'Handles product catalog & inventory',
    baseUrl: process.env.REACT_APP_PRODUCT_SERVICE_URL || 'http://localhost:5002',
  },
  {
    name: 'order-service',
    icon: '🛒',
    description: 'Processes orders & fulfillment',
    baseUrl: process.env.REACT_APP_ORDER_SERVICE_URL || 'http://localhost:5003',
  },
];

const POLL_INTERVAL = 3000;

/* ─── styles ─── */
const styles = {
  /* --- global --- */
  body: {
    margin: 0,
    padding: 0,
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    background: 'linear-gradient(135deg, #0f0f23 0%, #1a1a3e 40%, #0d1b2a 100%)',
    minHeight: '100vh',
    color: '#e0e0ff',
  },
  wrapper: {
    maxWidth: 1100,
    margin: '0 auto',
    padding: '40px 24px 60px',
  },

  /* --- header --- */
  header: {
    textAlign: 'center',
    marginBottom: 48,
  },
  badge: {
    display: 'inline-block',
    background: 'rgba(99, 102, 241, 0.15)',
    border: '1px solid rgba(99, 102, 241, 0.3)',
    borderRadius: 20,
    padding: '6px 16px',
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: '#818cf8',
    marginBottom: 16,
  },
  title: {
    fontSize: 40,
    fontWeight: 800,
    margin: '0 0 8px',
    background: 'linear-gradient(135deg, #818cf8 0%, #c084fc 50%, #f472b6 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 16,
    color: '#8888aa',
    margin: 0,
    fontWeight: 400,
  },

  /* --- stats bar --- */
  statsBar: {
    display: 'flex',
    gap: 16,
    marginBottom: 32,
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  statCard: {
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: 12,
    padding: '16px 28px',
    textAlign: 'center',
    backdropFilter: 'blur(10px)',
    minWidth: 140,
  },
  statValue: {
    fontSize: 28,
    fontWeight: 700,
    fontFamily: "'JetBrains Mono', monospace",
  },
  statLabel: {
    fontSize: 12,
    color: '#8888aa',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  /* --- service card --- */
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: 24,
    marginBottom: 40,
  },
  card: (stressing) => ({
    background: stressing
      ? 'linear-gradient(135deg, rgba(239,68,68,0.08) 0%, rgba(30,30,60,0.95) 100%)'
      : 'linear-gradient(135deg, rgba(99,102,241,0.06) 0%, rgba(30,30,60,0.95) 100%)',
    border: `1px solid ${stressing ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.07)'}`,
    borderRadius: 20,
    padding: 28,
    backdropFilter: 'blur(16px)',
    transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
    position: 'relative',
    overflow: 'hidden',
  }),
  cardGlow: (stressing) => ({
    position: 'absolute',
    top: -60,
    right: -60,
    width: 160,
    height: 160,
    borderRadius: '50%',
    background: stressing
      ? 'radial-gradient(circle, rgba(239,68,68,0.15) 0%, transparent 70%)'
      : 'radial-gradient(circle, rgba(99,102,241,0.1) 0%, transparent 70%)',
    pointerEvents: 'none',
    transition: 'background 0.4s ease',
  }),
  cardHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
    position: 'relative',
    zIndex: 1,
  },
  iconBox: {
    fontSize: 28,
    width: 48,
    height: 48,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
  },
  serviceName: {
    fontSize: 18,
    fontWeight: 700,
    margin: 0,
    fontFamily: "'JetBrains Mono', monospace",
  },
  serviceDesc: {
    fontSize: 13,
    color: '#8888aa',
    margin: '2px 0 0',
  },

  /* status + cpu row */
  metricsRow: {
    display: 'flex',
    gap: 12,
    marginBottom: 22,
    position: 'relative',
    zIndex: 1,
  },
  metricChip: (variant) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    background: variant === 'healthy'
      ? 'rgba(52,211,153,0.1)'
      : variant === 'stressing'
      ? 'rgba(239,68,68,0.12)'
      : 'rgba(251,191,36,0.1)',
    color: variant === 'healthy'
      ? '#34d399'
      : variant === 'stressing'
      ? '#f87171'
      : '#fbbf24',
    border: `1px solid ${
      variant === 'healthy'
        ? 'rgba(52,211,153,0.2)'
        : variant === 'stressing'
        ? 'rgba(239,68,68,0.2)'
        : 'rgba(251,191,36,0.2)'
    }`,
    flex: 1,
    justifyContent: 'center',
  }),
  dot: (variant) => ({
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: variant === 'healthy' ? '#34d399' : variant === 'stressing' ? '#f87171' : '#fbbf24',
    boxShadow: variant === 'stressing' ? '0 0 8px rgba(239,68,68,0.6)' : 'none',
    animation: variant === 'stressing' ? 'pulse 1.2s ease-in-out infinite' : 'none',
  }),

  /* cpu bar */
  cpuBarOuter: {
    height: 8,
    borderRadius: 4,
    background: 'rgba(255,255,255,0.06)',
    marginBottom: 22,
    overflow: 'hidden',
    position: 'relative',
    zIndex: 1,
  },
  cpuBarInner: (pct) => ({
    height: '100%',
    borderRadius: 4,
    width: `${Math.min(pct, 100)}%`,
    background:
      pct > 80
        ? 'linear-gradient(90deg, #ef4444, #f97316)'
        : pct > 50
        ? 'linear-gradient(90deg, #f59e0b, #eab308)'
        : 'linear-gradient(90deg, #34d399, #22d3ee)',
    transition: 'width 0.6s cubic-bezier(0.4, 0, 0.2, 1), background 0.4s ease',
  }),

  /* buttons */
  btnRow: {
    display: 'flex',
    gap: 12,
    position: 'relative',
    zIndex: 1,
  },
  btn: (variant, disabled) => ({
    flex: 1,
    padding: '12px 0',
    borderRadius: 12,
    border: 'none',
    fontSize: 13,
    fontWeight: 700,
    fontFamily: "'Inter', sans-serif",
    letterSpacing: 0.5,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.35 : 1,
    transition: 'all 0.25s ease',
    textTransform: 'uppercase',
    ...(variant === 'start'
      ? {
          background: disabled
            ? 'rgba(52,211,153,0.1)'
            : 'linear-gradient(135deg, #059669, #34d399)',
          color: '#fff',
          boxShadow: disabled ? 'none' : '0 4px 20px rgba(52,211,153,0.3)',
        }
      : {
          background: disabled
            ? 'rgba(239,68,68,0.08)'
            : 'linear-gradient(135deg, #dc2626, #f87171)',
          color: '#fff',
          boxShadow: disabled ? 'none' : '0 4px 20px rgba(239,68,68,0.3)',
        }),
  }),

  /* --- error state --- */
  errorChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    background: 'rgba(251,191,36,0.1)',
    color: '#fbbf24',
    border: '1px solid rgba(251,191,36,0.2)',
    flex: 1,
    justifyContent: 'center',
  },

  /* --- footer tip --- */
  footer: {
    background: 'rgba(99,102,241,0.06)',
    border: '1px solid rgba(99,102,241,0.12)',
    borderRadius: 16,
    padding: '24px 32px',
    textAlign: 'center',
  },
  footerTitle: {
    fontSize: 14,
    fontWeight: 700,
    color: '#818cf8',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  footerText: {
    fontSize: 14,
    color: '#8888aa',
    margin: '4px 0',
    lineHeight: 1.6,
  },
  code: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 13,
    background: 'rgba(255,255,255,0.06)',
    padding: '3px 8px',
    borderRadius: 6,
    color: '#c084fc',
  },
};

/* ─── keyframes (injected once) ─── */
const injectKeyframes = () => {
  if (document.getElementById('eks-keyframes')) return;
  const sheet = document.createElement('style');
  sheet.id = 'eks-keyframes';
  sheet.textContent = `
    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.5; transform: scale(1.4); }
    }
    @keyframes fadeInUp {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; }
  `;
  document.head.appendChild(sheet);
};

/* ─── ServiceCard component ─── */
function ServiceCard({ service, index }) {
  const [health, setHealth] = useState(null);
  const [stressStatus, setStressStatus] = useState({ stressing: false, cpu_percent: 0 });
  const [loading, setLoading] = useState({ start: false, stop: false });
  const [error, setError] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const [healthRes, stressRes] = await Promise.all([
        fetch(`${service.baseUrl}/health`),
        fetch(`${service.baseUrl}/stress/status`),
      ]);
      const healthData = await healthRes.json();
      const stressData = await stressRes.json();
      setHealth(healthData);
      setStressStatus(stressData);
      setError(false);
    } catch {
      setError(true);
    }
  }, [service.baseUrl]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const handleStress = async (action) => {
    const key = action === 'start' ? 'start' : 'stop';
    setLoading((prev) => ({ ...prev, [key]: true }));
    try {
      await fetch(`${service.baseUrl}/stress/${action}`, { method: 'POST' });
      await fetchStatus();
    } catch {
      /* noop */
    }
    setLoading((prev) => ({ ...prev, [key]: false }));
  };

  const isStressing = stressStatus.stressing;
  const cpu = stressStatus.cpu_percent?.toFixed(1) ?? '0.0';
  const statusVariant = error ? 'unreachable' : isStressing ? 'stressing' : 'healthy';
  const statusLabel = error ? 'Unreachable' : isStressing ? 'Stressing' : 'Healthy';

  return (
    <div
      style={{
        ...styles.card(isStressing),
        animation: `fadeInUp 0.5s ease ${index * 0.12}s both`,
      }}
    >
      <div style={styles.cardGlow(isStressing)} />

      {/* Header */}
      <div style={styles.cardHeader}>
        <div style={styles.iconBox}>{service.icon}</div>
        <div>
          <h2 style={styles.serviceName}>{service.name}</h2>
          <p style={styles.serviceDesc}>{service.description}</p>
        </div>
      </div>

      {/* Status + CPU chips */}
      <div style={styles.metricsRow}>
        <div style={styles.metricChip(statusVariant)}>
          <span style={styles.dot(statusVariant)} />
          {statusLabel}
        </div>
        <div
          style={styles.metricChip(
            parseFloat(cpu) > 80 ? 'stressing' : parseFloat(cpu) > 50 ? 'unreachable' : 'healthy'
          )}
        >
          <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>CPU</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>
            {cpu}%
          </span>
        </div>
      </div>

      {/* CPU progress bar */}
      <div style={styles.cpuBarOuter}>
        <div style={styles.cpuBarInner(parseFloat(cpu))} />
      </div>

      {/* Buttons */}
      <div style={styles.btnRow}>
        <button
          id={`${service.name}-start-stress`}
          style={styles.btn('start', isStressing || error)}
          disabled={isStressing || error}
          onClick={() => handleStress('start')}
        >
          {loading.start ? '⏳ Starting…' : '🔥 Start Stress'}
        </button>
        <button
          id={`${service.name}-stop-stress`}
          style={styles.btn('stop', !isStressing || error)}
          disabled={!isStressing || error}
          onClick={() => handleStress('stop')}
        >
          {loading.stop ? '⏳ Stopping…' : '❄️ Stop Stress'}
        </button>
      </div>
    </div>
  );
}

/* ─── App component ─── */
function App() {
  const [globalStats, setGlobalStats] = useState({
    total: SERVICES.length,
    healthy: 0,
    stressing: 0,
    avgCpu: 0,
  });

  useEffect(() => {
    injectKeyframes();

    const fetchGlobal = async () => {
      let healthy = 0;
      let stressing = 0;
      let totalCpu = 0;
      let reachable = 0;

      await Promise.all(
        SERVICES.map(async (svc) => {
          try {
            const res = await fetch(`${svc.baseUrl}/stress/status`);
            const data = await res.json();
            reachable++;
            totalCpu += data.cpu_percent || 0;
            if (data.stressing) stressing++;
            else healthy++;
          } catch {
            /* unreachable */
          }
        })
      );

      setGlobalStats({
        total: SERVICES.length,
        healthy,
        stressing,
        avgCpu: reachable > 0 ? (totalCpu / reachable).toFixed(1) : '0.0',
      });
    };

    fetchGlobal();
    const interval = setInterval(fetchGlobal, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, []);

  return (
    <div style={styles.body}>
      <div style={styles.wrapper}>
        {/* Header */}
        <header style={styles.header}>
          <div style={styles.badge}>☸ Kubernetes Autoscaling</div>
          <h1 style={styles.title}>EKS Scaling Demo</h1>
          <p style={styles.subtitle}>
            Trigger CPU stress on microservices to observe HPA &amp; Karpenter autoscaling in real-time
          </p>
        </header>

        {/* Stats bar */}
        <div style={styles.statsBar}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#818cf8' }}>{globalStats.total}</div>
            <div style={styles.statLabel}>Services</div>
          </div>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#34d399' }}>{globalStats.healthy}</div>
            <div style={styles.statLabel}>Healthy</div>
          </div>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#f87171' }}>{globalStats.stressing}</div>
            <div style={styles.statLabel}>Under Stress</div>
          </div>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#fbbf24' }}>{globalStats.avgCpu}%</div>
            <div style={styles.statLabel}>Avg CPU</div>
          </div>
        </div>

        {/* Service cards */}
        <div style={styles.cardGrid}>
          {SERVICES.map((svc, i) => (
            <ServiceCard key={svc.name} service={svc} index={i} />
          ))}
        </div>

        {/* Footer tip */}
        <div style={styles.footer}>
          <div style={styles.footerTitle}>💡 How it works</div>
          <p style={styles.footerText}>
            Click <strong>Start Stress</strong> to burn CPU on a microservice. The{' '}
            <strong>Horizontal Pod Autoscaler</strong> will detect the spike and scale out pods.
          </p>
          <p style={styles.footerText}>
            When cluster resources are exhausted, <strong>Karpenter</strong> provisions new{' '}
            <strong>On-Demand</strong> nodes automatically.
          </p>
          <p style={{ ...styles.footerText, marginTop: 14 }}>
            Watch scaling live:{' '}
            <span style={styles.code}>kubectl get pods -n eks-demo -w</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default App;
