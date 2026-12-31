import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Video, Clock, UserRound } from 'lucide-react';
import { tariffs } from '../../baimu/tariffs.mjs';

gsap.registerPlugin(ScrollTrigger);

const details = [
  { icon: Clock, text: `${tariffs.mx.lessonMinutes} minutos` },
  { icon: UserRound, text: 'Uno a uno' },
  { icon: Video, text: 'En línea' },
];

const markets = [
  { key: 'mx', label: 'México', action: 'Comprar en MXN' },
  { key: 'intl', label: 'Internacional', action: 'Comprar en USD' },
] as const;

export default function IndividualClass() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        contentRef.current?.querySelectorAll('.animate-item') || [],
        { y: 40, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.6,
          stagger: 0.1,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 70%',
            toggleActions: 'play none none reverse',
          },
        }
      );
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="clase-individual"
      ref={sectionRef}
      className="relative py-16 sm:py-20 lg:py-32 overflow-hidden"
    >
      <span id="trial" className="absolute top-0" aria-hidden="true" />
      {/* Background Image */}
      <div className="absolute inset-0">
        <img
          src="/baimu/lesson.webp"
          alt=""
          className="w-full h-full object-cover"
          style={{ filter: 'blur(2px)', opacity: 0.8, objectPosition: '69% 20%' }}
        />
      </div>

      {/* Dark overlay */}
      <div className="absolute inset-0" style={{ backgroundColor: 'rgba(80, 55, 51, 0.8)' }}>
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at center, rgba(131, 75, 65, 0.4), transparent)' }} />
      </div>

      <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div ref={contentRef} className="text-center">
          {/* Section Header */}
          <div className="animate-item inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-full mb-4 sm:mb-6" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
            <span className="text-xs sm:text-sm font-semibold text-white/90">Clase individual con Báimù</span>
          </div>

          <h2 className="animate-item text-3xl sm:text-4xl lg:text-5xl font-bold text-white mb-4 sm:mb-6">
            Tu primera clase de <span style={{ color: '#ebcd8e' }}>mandarín</span>
          </h2>

          <p className="animate-item text-base sm:text-xl text-white/80 mb-8 sm:mb-10 max-w-md sm:max-w-2xl mx-auto">
            ¿Ya sabes preguntar cuánto cuesta algo en chino? Ahora imagina que te contestan rapidísimo. En esta clase practicamos una conversación que te sirva, a tu ritmo. Al final te digo qué hiciste bien y qué te conviene reforzar.
          </p>

          {/* Details */}
          <div className="animate-item flex flex-wrap justify-center gap-2 sm:gap-4 mb-8 sm:mb-10">
            {details.map((detail, index) => (
              <div
                key={index}
                className="flex items-center gap-2 px-3 sm:px-5 py-2 sm:py-3 rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
              >
                <detail.icon className="w-4 sm:w-5 h-4 sm:h-5" style={{ color: '#ebcd8e' }} />
                <span className="text-xs sm:text-sm text-white/90 font-medium">{detail.text}</span>
              </div>
            ))}
          </div>

          <div className="animate-item grid gap-6 sm:grid-cols-2 sm:gap-4 max-w-2xl mx-auto">
            {markets.map(({ key, label, action }) => {
              const { plans, currency } = tariffs[key];
              return (
                <div key={key}>
                  <p className="text-white mb-3">{label} · <strong className="text-xl">${(plans[1] / 100).toLocaleString('es-MX')} {currency.toUpperCase()}</strong></p>
                  <a
                    href={`/baimu/alumno.html?lang=es&subject=zh&market=${key}&count=1`}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-4 bg-white font-bold rounded-full transition-all duration-300 hover:shadow-xl group text-sm sm:text-base"
                    style={{ color: '#503733' }}
                  >
                    {action}
                    <ArrowRight aria-hidden="true" className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </a>
                </div>
              );
            })}
          </div>
          <p className="animate-item mt-5 text-sm text-white/90">IVA incluido cuando aplica. Después de pagar, reserva en Mis clases.</p>
          <a href="/baimu/?lang=es&subject=zh#tarifas" className="animate-item inline-flex items-center min-h-11 font-semibold text-white underline underline-offset-4">
            Ver horarios y paquetes
          </a>
        </div>
      </div>
    </section>
  );
}
