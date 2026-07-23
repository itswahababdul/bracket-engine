import { useRef } from 'react';
import { buildTemplateWorkbook, triggerDownload } from '../engine/xlsxIO.js';

export default function UploadPanel({ onFile, errors, summary }) {
  const inputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onFile(file);
    e.target.value = '';
  };

  const downloadTemplate = () => {
    triggerDownload(buildTemplateWorkbook(), 'sports-at-lums-input-template.xlsx');
  };

  return (
    <div className="upload-panel">
      <div className="upload-row">
        <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>
          {summary ? 'Replace input file' : 'Upload input .xlsx'}
        </button>
        <button className="btn" onClick={downloadTemplate}>
          Download blank template
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        {summary && (
          <span className="upload-summary">
            {summary.entrantCount} entrants · {summary.sportCount} sports · {summary.venueCount} venue-days
          </span>
        )}
      </div>
      {errors?.length > 0 && (
        <ul className="upload-errors">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
