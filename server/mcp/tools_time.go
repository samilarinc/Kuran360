package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const isoDate = "2006-01-02"

var weekdays = map[string][]string{
	"tr": {"Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"},
	"en": {"Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"},
}

func addTimeTools(server *mcp.Server, lib *library) {
	type prayerInput struct {
		Place    string `json:"place" jsonschema:"A province or district of Türkiye: Ankara, Gebze, Ereğli Konya. Give the province too when you know it: several districts share a name"`
		Date     string `json:"date,omitempty" jsonschema:"First day, as YYYY-MM-DD (default: today in Türkiye)"`
		Days     int    `json:"days,omitempty" jsonschema:"Number of days (default 1, at most 31)"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_prayer_times", "Prayer Times in Türkiye",
		"Get Diyanet's prayer times (imsak, sunrise, dhuhr, asr, maghrib, isha) with the Hijri date for a province or district of Türkiye. Times are local, UTC+3. Imsak is when the fast starts, maghrib is iftar. There is no data for other countries.",
		func(schema *jsonschema.Schema) { limits(schema, "days", 31) },
		func(_ context.Context, in prayerInput) (string, error) {
			place, err := lib.findPlace(in.Place)
			if err != nil {
				return "", err
			}
			first := lib.today()
			if in.Date != "" {
				if first, err = parseDate(in.Date); err != nil {
					return "", err
				}
			}
			lines := []string{place.Name + " · Diyanet · " + siteURL + "/prayer-times"}
			if first.Equal(lib.today()) {
				lines = append(lines, say(in.Language, "Türkiye'de şu an: ", "Now in Türkiye: ")+lib.now().In(turkey).Format("2006-01-02 15:04"))
			}
			byYear := map[int]map[string]prayerDay{}
			for i := range defaultTo(in.Days, 1) {
				date := first.AddDate(0, 0, i)
				days, loaded := byYear[date.Year()]
				if !loaded {
					if days, err = lib.prayerYear(place, date.Year()); err != nil {
						return "", err
					}
					byYear[date.Year()] = days
				}
				day, known := days[date.Format(isoDate)]
				if !known {
					lines = append(lines, date.Format(isoDate)+": "+say(in.Language, "bu günün vakitleri burada yok", "no times for this day here"))
					continue
				}
				labels := say(in.Language, "%s %s (%s): İmsak %s, Güneş %s, Öğle %s, İkindi %s, Akşam %s, Yatsı %s",
					"%s %s (%s): Imsak %s, Sunrise %s, Dhuhr %s, Asr %s, Maghrib %s, Isha %s")
				lines = append(lines, fmt.Sprintf(labels, date.Format(isoDate), weekday(date, in.Language), day.Hijri,
					day.Imsak, day.Sunrise, day.Dhuhr, day.Asr, day.Maghrib, day.Isha))
			}
			return strings.Join(lines, "\n"), nil
		})

	type hijriInput struct {
		Date     string `json:"date,omitempty" jsonschema:"Gregorian date as YYYY-MM-DD, to turn into a Hijri one (default: today). Before 15 October 1582 too it is read as Gregorian, not Julian"`
		Hijri    string `json:"hijri,omitempty" jsonschema:"Hijri date to turn into a Gregorian one, as year-month-day (1448-09-01) or 1 Ramazan 1448"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "convert_hijri_date", "Hijri Date",
		"Convert a date between the Gregorian and the Hijri calendar as Diyanet (Türkiye) counts it, and name the holy day on it. Other countries can be a day apart. A Hijri day begins at the sunset before.",
		nil,
		func(_ context.Context, in hijriInput) (string, error) {
			c := &lib.calendar
			date := lib.today()
			var err error
			switch {
			case in.Date != "" && in.Hijri != "":
				return "", wrong("Give date or hijri, not both.")
			case in.Date != "":
				date, err = parseDate(in.Date)
			case in.Hijri != "":
				date, err = c.parseHijri(in.Hijri)
			}
			if err != nil {
				return "", err
			}
			hijri, known := c.hijri(date)
			if !known {
				return "", wrong("The calendar goes from %s to %s.", c.first().Format(isoDate), c.last().Format(isoDate))
			}
			lines := []string{fmt.Sprintf("%s %s = %s", date.Format(isoDate), weekday(date, in.Language), c.hijriText(hijri, in.Language))}
			if !c.official(date) {
				lines = append(lines, say(in.Language, "Hesapla bulundu, Diyanet'in takviminden bir iki gün sapabilir.", "Calculated: Diyanet's own calendar can be a day or two apart."))
			}
			if date.Before(gregorianReform) {
				lines = append(lines, say(in.Language,
					"Miladi tarih, bugünkü Gregoryen takvimin geriye uzatılmış hâlidir. Kaynaklar 15 Ekim 1582'den önce Jülyen takvimini kullanır; o tarihler birkaç gün farklıdır.",
					"The Gregorian date is in today's calendar extended backwards (proleptic). Sources use the Julian calendar before 15 October 1582, whose dates are some days apart."))
			}
			for _, day := range c.Days {
				if day.Date == date.Format(isoDate) {
					lines = append(lines, c.specialText(day, in.Language))
				}
			}
			return strings.Join(append(lines, siteURL+"/hijri-calendar"), "\n"), nil
		})

	type daysInput struct {
		Year      int    `json:"year,omitempty" jsonschema:"Gregorian year"`
		HijriYear int    `json:"hijri_year,omitempty" jsonschema:"Hijri year instead"`
		Language  string `json:"language,omitempty"`
	}
	addTool(server, "get_special_days", "Holy Days and Nights",
		"List the holy days and nights (kandils, start of Ramadan, Laylat al-Qadr, both eids, Ashura...) of a year as Diyanet (Türkiye) counts them. Without a year: the next ones from today. A night is on the evening before the day it is listed on.",
		nil,
		func(_ context.Context, in daysInput) (string, error) {
			c := &lib.calendar
			if in.Year != 0 && in.HijriYear != 0 {
				return "", wrong("Give year or hijri_year, not both.")
			}
			today := lib.today().Format(isoDate)
			var lines []string
			calculated := false
			for _, day := range c.Days {
				wanted := day.Date >= today && len(lines) < 13
				if in.Year != 0 {
					wanted = strings.HasPrefix(day.Date, strconv.Itoa(in.Year)+"-")
				} else if in.HijriYear != 0 {
					wanted = day.Hijri[0] == in.HijriYear
				}
				if wanted {
					lines = append(lines, c.specialText(day, in.Language))
					date, _ := time.Parse(isoDate, day.Date)
					calculated = calculated || !c.official(date)
				}
			}
			if len(lines) == 0 {
				return "", wrong("Holy days are known for the Hijri years %d-%d.", c.Days[0].Hijri[0], c.Days[len(c.Days)-1].Hijri[0])
			}
			if calculated {
				lines = append(lines, say(in.Language,
					fmt.Sprintf("%s ile %s dışındaki günler hesapla bulundu, Diyanet'in takviminden bir iki gün sapabilir.", c.KnownFrom, c.KnownTo),
					fmt.Sprintf("Days outside %s to %s are calculated: Diyanet's own calendar can be a day or two apart.", c.KnownFrom, c.KnownTo)))
			}
			return strings.Join(append(lines, siteURL+"/hijri-calendar"), "\n"), nil
		})
}

func weekday(date time.Time, language string) string {
	return weekdays[say(language, "tr", "en")][date.Weekday()]
}

func parseDate(text string) (time.Time, error) {
	date, err := time.Parse(isoDate, strings.TrimSpace(text))
	if err != nil {
		return date, wrong("%q is not a date: write it as YYYY-MM-DD.", text)
	}
	return date, nil
}

// ── Prayer times ────────────────────────────────────────────────────────────

type prayerDay struct {
	Gregorian string `json:"miladi"`
	Hijri     string `json:"hicri"`
	Imsak     string `json:"imsak"`
	Sunrise   string `json:"gunes"`
	Dhuhr     string `json:"ogle"`
	Asr       string `json:"ikindi"`
	Maghrib   string `json:"aksam"`
	Isha      string `json:"yatsi"`
	Index     int    `json:"date_index"`
}

// gregorianReform is the first day of the Gregorian calendar
var gregorianReform = time.Date(1582, 10, 15, 0, 0, 0, 0, time.UTC)

// otherPlaceNames are names people use for a place besides Diyanet's
var otherPlaceNames = map[string][]string{
	"Zonguldak/Karadeniz-eregli": {"Ereğli", "Kdz Ereğli"},
	"Samsun/19-mayis":            {"Ondokuzmayıs"},
}

// twinSuffix marks a district that has the name of another one: "Pazar-t" is Pazar in Tokat
var twinSuffix = regexp.MustCompile(`-[a-z]$`)

// placeKey is a place name as compared: folded and without spaces, as Diyanet splits some names ("Mustafa-kemalpasa")
func placeKey(name string) string { return strings.ReplaceAll(foldText(name), " ", "") }

func newPlace(p place) place {
	p.cityKey = placeKey(p.City)
	if p.District == "" {
		p.Name, p.keys = p.City, []string{p.cityKey}
		return p
	}
	parts := strings.Split(twinSuffix.ReplaceAllString(p.District, ""), "-")
	for i, part := range parts {
		parts[i] = strings.ToUpper(part[:1]) + part[1:]
	}
	district := strings.Join(parts, " ")
	p.Name = district + ", " + p.City
	for _, name := range append([]string{district, p.District}, otherPlaceNames[p.City+"/"+p.District]...) {
		key := placeKey(name)
		p.keys = append(p.keys, key, key+p.cityKey, p.cityKey+key)
	}
	return p
}

var aroundPlaceNames = []string{"merkez", "ili", "ilcesi", "turkiye", "turkey", "center", "province", "district"}

// findPlace finds a province by its name alone, a district with or without its province. It never guesses: times of
// another place look just as right.
func (l *library) findPlace(text string) (place, error) {
	words := slices.DeleteFunc(strings.Fields(foldText(strings.ReplaceAll(text, "-", " "))), func(word string) bool {
		return slices.Contains(aroundPlaceNames, word)
	})
	said := strings.Join(words, "")
	if said == "" {
		return place{}, wrong("Name a province or district of Türkiye.")
	}
	var exact, similar, city []place
	for _, p := range l.places {
		if slices.Contains(p.keys, said) {
			exact = append(exact, p)
		}
		if slices.Contains(words, p.cityKey) {
			city = append(city, p)
		} else if slices.ContainsFunc(words, func(word string) bool {
			return len(word) >= 3 && strings.Contains(p.keys[0], word) || len(word) >= 5 && distance(word, p.keys[0]) <= 1
		}) {
			similar = append(similar, p)
		}
	}
	switch len(exact) {
	case 0:
	case 1:
		return exact[0], nil
	default:
		return place{}, wrong("%q can be: %s. Give one of them, with its province.", text, placeNames(exact))
	}
	message := fmt.Sprintf("Diyanet's list has no place called %q.", text)
	if len(city) > 0 {
		message += fmt.Sprintf(" It has for %s: %s.", city[0].City, placeNames(city))
	}
	if len(similar) > 0 {
		message += fmt.Sprintf(" Names like it, which may be elsewhere: %s.", placeNames(similar))
	}
	return place{}, wrong("%s If it is a district of Türkiye without times of its own (many central ones), ask for its province and tell the user that the times are the province's.", message)
}

func placeNames(places []place) string {
	const most = 40
	var names []string
	for _, p := range places[:min(len(places), most)] {
		names = append(names, p.Name)
	}
	if more := len(places) - most; more > 0 {
		names = append(names, fmt.Sprintf("and %d more", more))
	}
	return strings.Join(names, "; ")
}

var gregorianYear = regexp.MustCompile(`\d{4}`)

// prayerYear reads a year of times by date. Each year has a folder on the site, where it stays when it is over; 2025_ezan,
// the only one old versions of the app read, holds the running year (server/prayer-times/swap_year.sh). An absent year
// gives no days.
func (l *library) prayerYear(p place, year int) (map[string]prayerDay, error) {
	for _, folder := range []string{strconv.Itoa(year) + "_ezan", "2025_ezan"} {
		raw, err := os.ReadFile(filepath.Join(l.site, folder, p.File))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		var rows []prayerDay
		if err := json.Unmarshal(raw, &rows); err != nil {
			return nil, err
		}
		days := map[string]prayerDay{}
		for _, row := range rows {
			if gregorianYear.FindString(row.Gregorian) == strconv.Itoa(year) {
				days[time.Date(year, 1, row.Index, 0, 0, 0, 0, time.UTC).Format(isoDate)] = row
			}
		}
		if len(days) > 0 {
			return days, nil
		}
	}
	return nil, nil
}

// ── Hijri calendar ──────────────────────────────────────────────────────────

func dayNumber(date time.Time) int { return int(date.Unix() / 86400) }
func dayDate(number int) time.Time { return time.Unix(int64(number)*86400, 0).UTC() }

func (c *calendar) first() time.Time { return dayDate(c.MonthStarts[0]) }

// last is the last day the table is sure of: its last month may have 29 days
func (c *calendar) last() time.Time { return dayDate(c.MonthStarts[len(c.MonthStarts)-1] + 28) }

func (c *calendar) official(date time.Time) bool {
	day := date.Format(isoDate)
	return day >= c.KnownFrom && day <= c.KnownTo
}

func (c *calendar) hijri(date time.Time) ([3]int, bool) {
	if date.Before(c.first()) || date.After(c.last()) {
		return [3]int{}, false
	}
	day := dayNumber(date)
	month, found := slices.BinarySearch(c.MonthStarts, day)
	if !found {
		month--
	}
	return [3]int{c.FirstYear + month/12, month%12 + 1, day - c.MonthStarts[month] + 1}, true
}

func (c *calendar) hijriText(hijri [3]int, language string) string {
	return fmt.Sprintf("%d %s %d%s (%d-%02d-%02d)", hijri[2], c.Months[say(language, "tr", "en")][hijri[1]-1], hijri[0], say(language, "", " AH"),
		hijri[0], hijri[1], hijri[2])
}

var (
	hijriNumbers = regexp.MustCompile(`^\s*(\d{1,4})-(\d{1,2})-(\d{1,2})\s*$`)
	hijriWords   = regexp.MustCompile(`^\s*(\d{1,2})\.?\s+(.+?)\s+(\d{1,4})(?:\s*(?i:ah|h\.?))?\s*$`)
)

func (c *calendar) parseHijri(text string) (time.Time, error) {
	var year, month, day int
	if match := hijriNumbers.FindStringSubmatch(text); match != nil {
		year, _ = strconv.Atoi(match[1])
		month, _ = strconv.Atoi(match[2])
		day, _ = strconv.Atoi(match[3])
	} else if match := hijriWords.FindStringSubmatch(text); match != nil {
		year, _ = strconv.Atoi(match[3])
		day, _ = strconv.Atoi(match[1])
		for _, names := range c.Months {
			for i, name := range names {
				if nameKey(name) == nameKey(match[2]) {
					month = i + 1
				}
			}
		}
	}
	at := (year-c.FirstYear)*12 + month - 1
	if month < 1 || month > 12 || day < 1 || year < c.FirstYear || at >= len(c.MonthStarts) {
		return time.Time{}, wrong("%q is not a Hijri date: write it as 1448-09-01 or 1 Ramazan 1448. Months: %s.", text, strings.Join(c.Months["tr"], ", "))
	}
	length := 29
	if at+1 < len(c.MonthStarts) {
		length = c.MonthStarts[at+1] - c.MonthStarts[at]
	}
	if day > length {
		return time.Time{}, wrong("%s %d has %d days.", c.Months["tr"][month-1], year, length)
	}
	return dayDate(c.MonthStarts[at] + day - 1), nil
}

func (c *calendar) specialText(day calendarDay, language string) string {
	special := c.SpecialDays[day.ID]
	date, _ := time.Parse(isoDate, day.Date)
	text := fmt.Sprintf("- %s %s, %s: %s (%s).", day.Date, weekday(date, language), c.hijriText(day.Hijri, language), special.Name.in(language), special.Arabic)
	if special.Night {
		starts, _ := time.Parse(isoDate, day.Starts)
		text += fmt.Sprintf(say(language, " Gecesi %s %s akşamı başlar.", " Its night begins on the evening of %s, %s."), day.Starts, weekday(starts, language))
	}
	return text + " " + special.Text.in(language)
}
