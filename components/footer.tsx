export function Footer() {
  return (
    <footer className="border-t border-border/50 bg-card mt-auto shadow-sm">
      <div className="container mx-auto px-4 py-6">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">Disclaimer:</strong> Unofficial synthetic practice aid not affiliated with or endorsed by the International Baccalaureate Organization (IBO), AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK. Direct IP contact:{' '}
            <a href="mailto:legal@sixthphysics.co.uk" className="underline">
              legal@sixthphysics.co.uk
            </a>
            .
          </p>
          <div className="flex items-center gap-4 text-sm">
            <a
              href="/legal/"
              className="text-muted-foreground hover:text-primary transition-all duration-300 hover:underline"
            >
              Legal &amp; Privacy
            </a>
            <span className="text-muted-foreground/50">•</span>
            <a
              href="https://github.com/sixthphysics/sixthphysics"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-primary transition-all duration-300 hover:underline"
            >
              GitHub Repository
            </a>
            <span className="text-muted-foreground/50">•</span>
            <a
              href="https://github.com/sixthphysics/sixthphysics/blob/main/NOTICE.md"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-primary transition-all duration-300 hover:underline"
            >
              PolyForm Noncommercial 1.0.0
            </a>
          </div>
        </div>

        {/* Gradient line */}
        <div className="mt-4 h-px bg-gradient-to-r from-transparent via-border to-transparent"></div>

        <div className="mt-4 text-center">
          <p className="text-xs text-muted-foreground/70">
            SixthPhysics · Independent synthetic pre-university physics practice
          </p>
        </div>
      </div>
    </footer>
  )
}
