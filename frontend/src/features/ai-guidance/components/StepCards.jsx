export default function StepCards({ steps }) {
  return (
    <div className="aig-steps">
      {steps.map((step, i) => (
        <div className="aig-step" key={i}>
          <div className="aig-step-number">{i + 1}</div>
          <div className="aig-step-body">
            <span className="aig-step-title">
              {/[.!?:]$/.test(step.title) ? step.title : step.title + '.'}
            </span>{' '}
            {step.detail && <span className="aig-step-detail">{step.detail}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}