import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MapPin, Briefcase, Play, Award } from 'lucide-react';

gsap.registerPlugin(ScrollTrigger);

const stats = [
  { icon: Briefcase, value: '6+', label: 'Años de experiencia' },
  { icon: Play, value: '2M+', label: 'vistas promedio al mes en short form', kit: true },
  { icon: Award, value: '50+', label: 'Clientes satisfechos' },
];

export default function About() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      // Image reveal animation
      gsap.fromTo(
        imageRef.current,
        { clipPath: 'circle(0% at 50% 50%)', opacity: 0 },
        {
          clipPath: 'circle(100% at 50% 50%)',
          opacity: 1,
          duration: 1.2,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 70%',
            toggleActions: 'play none none reverse',
          },
        }
      );

      // Content animation
      const contentElements = contentRef.current?.querySelectorAll('.animate-item');
      if (contentElements) {
        gsap.fromTo(
          contentElements,
          { y: 40, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            stagger: 0.1,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: contentRef.current,
              start: 'top 70%',
              toggleActions: 'play none none reverse',
            },
          }
        );
      }

      // Stats animation
      const statItems = statsRef.current?.querySelectorAll('.stat-item');
      if (statItems) {
        gsap.fromTo(
          statItems,
          { y: 30, opacity: 0, scale: 0.9 },
          {
            y: 0,
            opacity: 1,
            scale: 1,
            duration: 0.5,
            stagger: 0.15,
            ease: 'back.out(1.7)',
            scrollTrigger: {
              trigger: statsRef.current,
              start: 'top 80%',
              toggleActions: 'play none none reverse',
            },
          }
        );
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="about"
      ref={sectionRef}
      className="relative py-20 lg:py-32 overflow-hidden"
      style={{ backgroundColor: '#fef1e8' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-16">
          <span className="text-sm font-semibold tracking-wider uppercase" style={{ color: '#834b41' }}>
            ¿Quiénes somos?
          </span>
        </div>

        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          {/* Image */}
          <div ref={imageRef} className="relative">
            <div className="relative rounded-3xl overflow-hidden shadow-brand-lg">
              <img
                src="/baimu/yuyuan.webp"
                alt="Báimù sonriendo en Yuyuan, Shanghái"
                className="w-full h-auto object-cover"
                style={{ aspectRatio: '434 / 475', objectPosition: '87% center' }}
              />
              <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(80, 55, 51, 0.3), transparent)' }} />
            </div>
            
            {/* Floating badge */}
            <div className="absolute -bottom-6 -right-6 bg-white px-6 py-4 rounded-2xl shadow-brand-lg">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ backgroundColor: '#834b41' }}>
                  <MapPin className="w-6 h-6 text-white" />
                </div>
                <div>
                  <p className="text-sm" style={{ color: '#50373399' }}>De</p>
                  <p className="font-bold" style={{ color: '#503733' }}>Xalapa, Veracruz</p>
                </div>
              </div>
            </div>
          </div>

          {/* Content */}
          <div ref={contentRef} className="lg:pl-8">
            <h2 className="animate-item text-4xl lg:text-5xl font-bold mb-6" style={{ color: '#503733' }}>
              ¡Hola! Soy <span style={{ color: '#834b41' }}>Báimù 白暮</span>
            </h2>

            <div className="space-y-4 text-lg leading-relaxed" style={{ color: '#503733cc' }}>
              <p className="animate-item">
                La primera vez que pisé China, en 2024, ya llevaba <strong style={{ color: '#503733' }}>cuatro años trabajando en mandarín</strong>. ¿Dónde lo aprendí? Aquí en México.
              </p>

              <p className="animate-item">
                Me llamo Jorge Benítez y soy de <strong style={{ color: '#503733' }}>Xalapa, Veracruz</strong>. Empecé a estudiar chino en 2018, a los <span className="font-bold" style={{ color: '#834b41' }}>19 años</span>. A los 21 ya era asistente e intérprete del director regional de ventas de <strong>OPPO México</strong>.
              </p>

              <p className="animate-item">
                Después trabajé en la cadena de suministro de <strong>Huawei</strong> para Latinoamérica. También he trabajado como intérprete para <strong>KUKA HOME</strong>. A los <span className="font-bold" style={{ color: '#834b41' }}>23</span> empecé a contar en redes lo que me pasaba por hablar chino.
              </p>

              <p className="animate-item">
                Hoy, si me ves regateando un reloj en un video, puede que esa sea tu próxima clase. Escuchamos lo que me contestó el vendedor, lo desciframos juntos y luego <strong style={{ color: '#834b41' }}>te toca negociar a ti</strong>.
              </p>

              <div className="animate-item rounded-2xl p-6 mt-6" style={{ backgroundColor: '#ffffff' }}>
                <p style={{ color: '#503733' }}>
                  Mi esposa, <strong style={{ color: '#834b41' }}>Yuchen</strong>, es de Shanghái y lleva más de nueve años hablando español. Ella aprendió mi idioma y yo el suyo. Así nació <strong>¡QuéChino!</strong> Yuchen diseñó nuestro logo, le dio vida a Baimumu y convierte nuestras historias en material de clase.
                </p>
                <p className="mt-3" style={{ color: '#503733' }}>
                  En casa somos cuatro. También están <strong>Layla</strong>, nuestra perrita, y <strong>Chester</strong>, nuestro gatito. Y antes de que preguntes si Baimumu cuenta como la quinta, te cuento que mide tres cocos y come esquites con chile.
                </p>
                <a className="mt-4 inline-flex items-center gap-2 font-bold underline underline-offset-4" style={{ color: '#834b41' }} href="/baimu/?lang=es#familia">
                  Conoce a Baimumu <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div
          ref={statsRef}
          className="grid sm:grid-cols-3 gap-6 mt-20"
        >
          {stats.map((stat, index) => (
            <div
              key={index}
              className="stat-item bg-white rounded-3xl p-8 shadow-brand text-center transition-all duration-300 hover:shadow-brand-lg hover:scale-105"
            >
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: '#ebcd8e40' }}>
                <stat.icon className="w-8 h-8" style={{ color: '#834b41' }} />
              </div>
              <div className="text-4xl font-bold mb-2" style={{ color: '#834b41' }}>{stat.value}</div>
              <div style={{ color: '#50373399' }}>{stat.label}</div>
              {stat.kit && <a className="mt-4 inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#834b41] text-white font-semibold hover:bg-[#503733]" href="/baimu/media-kit.html?lang=es">Ver media kit <span aria-hidden="true">↗</span></a>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
