// ─────────────────────────────────────────────────────────────────────────────
// Titan Installer — Install Location Step
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { useInstallerStore } from '../store/installer-store.js';

export function InstallLocationStep() {
  const { installDir, setInstallDir, systemCheck, setSystemCheck, nextStep, prevStep } = useInstallerStore();
  const [isChoosing, setIsChoosing] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [validatedInstallDir, setValidatedInstallDir] = useState(installDir);

  const checkInstallDir = async (dir: string) => {
    try {
      const result = await window.installer.installer.systemCheck(dir);
      setSystemCheck(result);
      setValidatedInstallDir(dir);
      setCheckError('');
    } catch (error) {
      setCheckError(error instanceof Error ? error.message : 'Unable to verify installation directory');
    }
  };

  const handleChoose = async () => {
    setIsChoosing(true);
    setCheckError('');
    try {
      const result = await window.installer.installer.chooseDirectory();
      if (!result.cancelled && result.path) {
        setInstallDir(result.path);
        await checkInstallDir(result.path);
      }
    } catch (error) {
      setCheckError(error instanceof Error ? error.message : 'Unable to choose installation directory');
    } finally {
      setIsChoosing(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>Installation Location</h2>
        <p style={styles.subtitle}>Choose where to install Titan Production Suite</p>
      </div>

      <div style={styles.body}>
        <div style={styles.pathSection}>
          <label style={styles.label}>Installation Directory</label>
          <div style={styles.pathRow}>
            <input
              type="text"
              value={installDir}
              onChange={e => { setInstallDir(e.target.value); setCheckError(''); }}
              onBlur={() => { void checkInstallDir(installDir); }}
              style={styles.pathInput}
            />
            <button onClick={handleChoose} disabled={isChoosing} style={styles.browseBtn}>
              {isChoosing ? '...' : 'Browse'}
            </button>
          </div>
        </div>
        {checkError && <p style={styles.errorText}>{checkError}</p>}
        {systemCheck && !systemCheck.passes && (
          <p style={styles.errorText}>{systemCheck.issues.join(' ')}</p>
        )}

        <div style={styles.infoBox}>
          <div style={styles.infoTitle}>Installation Notes</div>
          <ul style={styles.infoList}>
            <li>Titan will create subdirectories for each installed component</li>
            <li>A shared library directory will be created for fonts and profiles</li>
            <li>Desktop shortcuts will be created in your user profile</li>
            <li>The TitanDaemon service will be registered with your OS</li>
          </ul>
        </div>
      </div>

      <div style={styles.footer}>
        <button onClick={prevStep} style={styles.backBtn}>← Back</button>
        <button onClick={nextStep} disabled={!systemCheck?.passes || Boolean(checkError) || validatedInstallDir !== installDir} style={{ ...styles.nextBtn, opacity: systemCheck?.passes && !checkError && validatedInstallDir === installDir ? 1 : 0.5 }}>Next →</button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: 'flex', flexDirection: 'column', height: '100%' },
  header: { padding: '20px 24px 8px' },
  title: { fontSize: 20, fontWeight: 700, margin: 0, color: '#FFF' },
  subtitle: { fontSize: 12, color: '#666', marginTop: 4 },
  body: { flex: 1, padding: '20px 24px' },
  pathSection: { marginBottom: 24 },
  label: { display: 'block', fontSize: 11, color: '#666', textTransform: 'uppercase', marginBottom: 6 },
  pathRow: { display: 'flex', gap: 8 },
  pathInput: {
    flex: 1, padding: '10px 14px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: '#1A1A30', color: '#E0E0E0', fontSize: 13, outline: 'none',
    fontFamily: 'monospace',
  },
  browseBtn: {
    padding: '10px 16px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: '#1A1A30', color: '#AAA', fontSize: 12, cursor: 'pointer',
  },
  errorText: { fontSize: 12, color: '#FF6B6B', margin: '8px 0' },
  infoBox: {
    padding: '16px', border: '1px solid #1E1E3A', borderRadius: 8,
    backgroundColor: '#12122A',
  },
  infoTitle: { fontSize: 12, fontWeight: 600, color: '#888', marginBottom: 8 },
  infoList: { fontSize: 12, color: '#666', lineHeight: 2, paddingLeft: 16 },
  footer: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 24px', borderTop: '1px solid #1E1E3A',
  },
  backBtn: {
    padding: '8px 16px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: 'transparent', color: '#AAA', fontSize: 13, cursor: 'pointer',
  },
  nextBtn: {
    padding: '8px 20px', border: 'none', borderRadius: 6,
    backgroundColor: '#6C63FF', color: '#FFF', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
};
