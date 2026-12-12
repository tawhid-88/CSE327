import React from 'react';
import { ArrowRight } from 'lucide-react';
import { STATUS_LABELS } from '../cgpaUtils';

export default function PrerequisiteChain({ chain }) {
  if (!Array.isArray(chain) || chain.length === 0) {
    return <p className="cga-chain-empty">This course has no prerequisites.</p>;
  }

  return (
    <ol className="cga-chain" aria-label="Prerequisite chain">
      {chain.map((node, index) => (
        <li key={node.code} className="cga-chain-item">
          <div className={`cga-chain-node cga-chain-${node.status}`}>
            <span className="cga-chain-code">{node.code}</span>
            <span className="cga-chain-title">{node.title}</span>
            <span className="cga-chain-status">
              {STATUS_LABELS[node.status] || node.status}
            </span>
          </div>
          {index < chain.length - 1 && (
            <ArrowRight className="cga-chain-arrow" size={18} aria-hidden="true" />
          )}
        </li>
      ))}
    </ol>
  );
}