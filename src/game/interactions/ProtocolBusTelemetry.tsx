import type { Locale } from '../../i18n';

export function ProtocolBusTelemetry({ locale, routeHeld, busArmed, progress }: {
  locale: Locale;
  routeHeld: boolean;
  busArmed: boolean;
  progress: number;
}) {
  const zh = locale === 'zh-CN';
  const isolated = progress >= 1;
  return (
    <div className="protocol-bus-diagram" data-isolated={isolated || undefined} data-armed={busArmed || undefined}>
      <div className="protocol-independent-line" data-held={routeHeld || undefined}>
        <span>{zh ? '新航线' : 'NEW COURSE'}</span>
        <i aria-hidden /><strong>{routeHeld ? (zh ? '保持' : 'HELD') : (zh ? '待固定' : 'STANDBY')}</strong>
      </div>
      <div className="protocol-bus-line">
        <span>BUS B</span>
        <div className="protocol-bus-cells" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => <i key={index} className="protocol-bus-cell" data-off={progress > index / 8 || undefined} />)}
        </div>
        <strong>{isolated ? (zh ? '已隔离' : 'ISOLATED') : progress > 0 ? (zh ? '切断中' : 'CUTTING') : (zh ? '供电' : 'POWERED')}</strong>
      </div>
      <div className="protocol-independent-line protocol-life-support" data-held>
        <span>{zh ? '生命维持' : 'LIFE SUPPORT'}</span>
        <i aria-hidden /><strong>{zh ? '独立回路' : 'INDEPENDENT'}</strong>
      </div>
    </div>
  );
}
