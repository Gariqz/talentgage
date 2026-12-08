library(shiny)
source("R/01_descriptive.R", local = TRUE)
source("R/02_worked_steps.R", local = TRUE)

# Bundled dataset only. User-upload ingestion remains behind its own quality gates.
data <- read.csv("data/processed/jabar_labour_2025_wide.csv", stringsAsFactors = FALSE)
indicators <- c("Pencari kerja terdaftar" = "pencari_kerja", "Lowongan terdaftar" = "lowongan",
                "Penempatan tenaga kerja" = "penempatan")
columns <- as.vector(outer(unname(indicators), c("L", "P", "Total"), paste, sep = "_"))
stopifnot(nrow(data) == 27L, !anyDuplicated(data$wilayah_id), all(data$tahun == 2025),
          all(columns %in% names(data)), !anyNA(data[, columns]),
          all(vapply(data[, columns], function(x) is.numeric(x) && all(is.finite(x) & x >= 0 & x == trunc(x)), logical(1))))
fmt <- function(x) ifelse(is.na(x), "Tidak terdefinisi", format(x, digits = 9, trim = TRUE, big.mark = ".", decimal.mark = ",", scientific = FALSE))
html_table <- function(x, caption) {
  display <- lapply(x, function(v) if (is.numeric(v)) fmt(v) else as.character(v))
  tags$div(class = "table-scroll", tabindex = "0", role = "region", `aria-label` = caption,
    tags$table(tags$caption(caption),
      tags$thead(tags$tr(lapply(names(x), function(n) tags$th(scope = "col", n)))),
      tags$tbody(lapply(seq_len(nrow(x)), function(i) tags$tr(lapply(display, function(v) tags$td(v[i])))))))
}
metric_card <- function(label, output) tags$div(class = "card", tags$div(class = "metric-label", label),
  tags$div(class = "metric", textOutput(output)))

ui <- tags$html(lang = "id",
  tags$head(tags$title("TalentGage — Ukur, lalu pahami"),
    tags$meta(name = "viewport", content = "width=device-width, initial-scale=1"),
    tags$link(rel = "stylesheet", href = "css/talentgage.css"),
    tags$script(src = "js/nav.js", defer = NA)),
  tags$body(tags$a(class = "skip-link", href = "#main", "Lewati navigasi"),
    tags$div(class = "app-shell",
      tags$aside(class = "sidebar",
        tags$div(class = "brand", tags$img(src = "brand/talentgage-symbol.svg", alt = ""), "TalentGage"),
        tags$div(tags$div(class = "eyebrow", "Open Measure"), tags$p(class = "muted text-sm mt-2", "Trace the data.\nUnderstand the measure.")),
        tags$nav(`aria-label` = "Bagian halaman",
          tags$a(href = "#overview", "01  Ringkasan wilayah"),
          tags$a(href = "#worked", "02  Telusuri hitungan"),
          tags$a(href = "#source", "03  Sumber & batasan")),
        tags$footer(class = "mt-auto", "Prototipe 0.1 · Offline", tags$p(class = "muted mt-2", "27 wilayah, bukan 27 individu."))),
      tags$main(id = "main", class = "p-5 md:p-10 min-w-0",
        tags$header(class = "mb-6", tags$p(class = "eyebrow text-teal", "Catatan ketenagakerjaan · Jawa Barat · 2025"),
          tags$h1("Ukur wilayah.", tags$br(), "Pahami hitungannya."),
          tags$p(class = "muted max-w-3xl", "Baca angka administratif, lihat sebarannya, lalu telusuri setiap langkah perhitungan. Tidak ada skor mutu atau penilaian bakat individu.")),
        tags$div(class = "audit-note mb-6", tags$strong("Audit bersyarat — selisih sumber belum terselesaikan."),
          tags$div("Pencari kerja: jumlah 27 wilayah 335.871; total provinsi tercetak 333.925. Selisih +1.946. Penyebab belum diketahui; angka sumber dipertahankan.")),
        tags$section(id = "overview", `aria-labelledby` = "overview-title",
          tags$div(class = "section-index", "01 / RINGKASAN WILAYAH"), tags$h2(id = "overview-title", "Satu indikator, satu cakupan"),
          tags$div(class = "card filters grid grid-cols-1 md:grid-cols-3 gap-5 mb-5",
            selectInput("indicator", "Indikator", indicators, selectize = FALSE),
            selectInput("sex", "Jenis kelamin", c("Jumlah (L + P)" = "Total", "Laki-laki" = "L", "Perempuan" = "P"), selectize = FALSE),
            selectInput("scope", "Cakupan wilayah", c("Seluruh 27 kabupaten/kota" = "Semua", "18 kabupaten" = "Kabupaten", "9 kota" = "Kota"), selectize = FALSE)),
          tags$p(class = "muted text-sm", textOutput("scope_note", inline = TRUE)),
          tags$div(class = "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5",
            metric_card("Jumlah baris wilayah (bukan total provinsi tercetak)", "total"),
            metric_card("Rata-rata per wilayah", "mean"), metric_card("Median per wilayah", "median"), metric_card("Wilayah valid", "n")),
          tags$div(class = "card mb-5", tags$h3("Sebaran hitungan administratif"),
            tags$div(class = "table-scroll", tabindex = "0", role = "region", `aria-label` = "Grafik wilayah, geser horizontal pada layar kecil",
              tags$div(style = "min-width:560px", plotOutput("distribution", height = "520px"))),
            tags$p(class = "muted text-sm", "Batang diurutkan berdasarkan hitungan. Besar angka bukan ukuran keberhasilan daerah; ukuran wilayah dan pencatatan dapat berpengaruh."),
            tags$details(tags$summary("Buka tabel seluruh nilai (alternatif grafik)"), uiOutput("values"))),
          tags$details(class = "card mb-8", tags$summary("Statistik lengkap & konvensi"), uiOutput("summary"))),
        tags$section(id = "worked", `aria-labelledby` = "worked-title", class = "mb-8",
          tags$div(class = "section-index", "02 / TELUSURI HITUNGAN"), tags$h2(id = "worked-title", "Bukan sekadar hasil akhir"),
          tags$div(class = "card",
            tags$div(class = "grid grid-cols-1 md:grid-cols-2 gap-5 filters",
              selectInput("statistic", "Hitungan yang ditelusuri", c("Rata-rata" = "mean", "Median" = "median", "Simpangan baku" = "sd"), selectize = FALSE),
              selectInput("denominator", "Penyebut simpangan baku", c("n − 1 (konvensi sd R)" = "n-1", "n (ringkasan populasi wilayah terpilih)" = "n"), selectize = FALSE)),
            tags$div(id = "step-nav", class = "step-controls flex flex-wrap gap-3 mt-4", role = "group", `aria-label` = "Navigasi langkah; tombol panah kiri dan kanan tersedia di grup ini",
              actionButton("prev", "Sebelumnya"), actionButton("next_step", "Selanjutnya", class = "primary"),
              actionButton("show_all", "Tampilkan semua"), actionButton("replay", "Ulangi langkah")),
            tags$p(class = "mt-4 text-sm text-teal", role = "status", `aria-live` = "polite", textOutput("step_status", inline = TRUE)),
            uiOutput("steps"))),
        tags$section(id = "source", `aria-labelledby` = "source-title", class = "card mb-6",
          tags$div(class = "section-index", "03 / SUMBER & BATASAN"), tags$h2(id = "source-title", "Jejak data tetap terlihat"),
          tags$p("BPS, Provinsi Jawa Barat Dalam Angka 2026, Tabel 3.2.17, data 2025. Halaman buku 163–165; PDF 219–221. Sumber tercetak: Disnakertrans Jawa Barat."),
          tags$ul(tags$li("Data agregat sekunder resmi; unit analisis wilayah, bukan data mentah per orang."),
            tags$li("Pencari kerja terdaftar bukan total penganggur atau TPT Sakernas. Status AK-1 tidak diasumsikan."),
            tags$li("Satuan rinci, stock/flow, deduplikasi, dan kohor belum dikonfirmasi. Tidak ada rasio penempatan/lowongan atau peluang diterima."),
            tags$li("Korelasi, p-value, dan inferensi belum diaktifkan. Data ini tidak menjawab hubungan tingkat individu."),
            tags$li("Simpangan baku n−1 bukan bukti sampel acak. Kuartil memakai quantile type 7.")),
          tags$details(tags$summary("Checksum sumber PDF (SHA-256)"), tags$p(class = "break-all text-sm", "8402fdd884206a8c0c74c82ff973439b49103e127ea32393abf28b1c9df9a60d")),
          tags$p(class = "muted text-sm", "Berkas asli, 252 sel ekstraksi, audit, dan metode tersedia dalam folder data/ serta docs/VALIDATION_REPORT.md proyek. Hak redistribusi belum diverifikasi.")),
        tags$footer(class = "muted", "Komputasi base R & stats · CSS Tailwind lokal · Tanpa CDN, telemetry, atau perhitungan statistik JavaScript.")))))

server <- function(input, output, session) {
  selected <- reactive({
    req(input$indicator %in% unname(indicators), input$sex %in% c("L", "P", "Total"), input$scope %in% c("Semua", "Kabupaten", "Kota"))
    if (input$scope == "Semua") data else data[data$tipe_wilayah == input$scope, , drop = FALSE]
  })
  x <- reactive(selected()[[paste(input$indicator, input$sex, sep = "_")]])
  summary <- reactive(describe_values(x(), denominator = input$denominator))
  output$total <- renderText(fmt(summary()[["sum"]]))
  output$mean <- renderText(fmt(summary()[["mean"]]))
  output$median <- renderText(fmt(summary()[["median"]]))
  output$n <- renderText(paste(summary()[["n_valid"]], "/", summary()[["n_total"]]))
  output$scope_note <- renderText(paste(nrow(selected()), "wilayah ·", if (input$scope == "Semua") "cakupan Jawa Barat" else paste("subset", input$scope), "· hitungan administratif; satuan rinci belum dikonfirmasi · tidak mengubah angka sumber"))
  output$values <- renderUI(html_table(data.frame(Wilayah = selected()$wilayah_id, Nilai = x()), "Nilai sumber sesuai filter aktif"))
  output$summary <- renderUI({
    labels <- c("Total observasi", "Valid", "Missing", "Jumlah baris", "Rata-rata", "Median", "Minimum", "Maksimum", "Rentang", "Q1 (type 7)", "Q3 (type 7)", "IQR", paste("SD, penyebut", input$denominator))
    html_table(data.frame(Statistik = labels, Nilai = as.numeric(summary())), "Ringkasan deskriptif wilayah terpilih")
  })
  output$distribution <- renderPlot({
    v <- x(); names(v) <- selected()$wilayah_id
    par(mar = c(4, 12, 1, 1), mgp = c(2.5, .6, 0), family = "sans", bg = "#fffefa", col.axis = "#182c35", col.lab = "#182c35")
    barplot(sort(v), horiz = TRUE, las = 1, col = "#176b68", border = NA, cex.names = .68, xlab = "Hitungan administratif (bukan tingkat/rate)")
  }, res = 110, alt = "Grafik batang horizontal hitungan administratif menurut wilayah. Semua nilai tersedia pada tabel di bawah grafik.")
  trace <- reactive(worked_steps(x(), selected()$wilayah_id, statistic = input$statistic,
    denominator = input$denominator, context = list(indicator = names(indicators)[match(input$indicator, indicators)],
      sex = input$sex, scope = input$scope, period = "2025", source = "BPS Tabel 3.2.17, 2025, PDF 219–221",
      unit = "hitungan administratif; satuan rinci belum dikonfirmasi", status = "Deskriptif bersyarat; selisih total provinsi +1.946")))
  step <- reactiveVal(1L)
  all_steps <- reactiveVal(FALSE)
  observeEvent(list(input$indicator, input$sex, input$scope, input$statistic, input$denominator), { step(1L); all_steps(FALSE) })
  observeEvent(input$prev, { all_steps(FALSE); step(max(1L, step() - 1L)) })
  observeEvent(input$next_step, { all_steps(FALSE); step(min(5L, step() + 1L)) })
  observeEvent(input$show_all, all_steps(TRUE))
  observeEvent(input$replay, { all_steps(FALSE); step(1L) })
  output$step_status <- renderText(if (all_steps()) "Semua 5 langkah ditampilkan. Tidak ada perpindahan otomatis." else paste("Langkah", step(), "dari 5 · kendali di tangan Anda"))
  output$steps <- renderUI({
    stages <- trace(); indices <- if (all_steps()) 1:5 else step()
    tagList(lapply(indices, function(i) {
      s <- stages[[i]]
      tags$article(class = "step-card", tags$h3(s$title), tags$p(s$text),
        if (!is.null(s$table)) html_table(s$table, paste("Rincian langkah", i)))
    }))
  })
}
shinyApp(ui, server, options = list(host = "127.0.0.1"))
